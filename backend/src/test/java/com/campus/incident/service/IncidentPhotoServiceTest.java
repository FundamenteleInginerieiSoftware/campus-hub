package com.campus.incident.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.description;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.campus.common.error.InvalidStateTransitionException;
import com.campus.common.error.NotFoundException;
import com.campus.storage.api.StorageService;
import java.io.ByteArrayInputStream;
import java.io.InputStream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InOrder;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.Resource;
import org.springframework.transaction.CannotCreateTransactionException;

/**
 * Upload: the order of the three steps and who deletes the file when step 3 fails (#467 P2-6). Download: only the key
 * is read in a transaction, the file is loaded after it (5 Dec bug hunt).
 */
@ExtendWith(MockitoExtension.class)
class IncidentPhotoServiceTest {

    private static final String NEW_KEY = "22222222-2222-2222-2222-222222222222.png";

    @Mock
    private IncidentService incidentService;

    @Mock
    private StorageService storageService;

    private final InputStream content = new ByteArrayInputStream(new byte[] {1, 2, 3});
    private IncidentPhotoService photoService;

    @BeforeEach
    void setUp() {
        photoService = new IncidentPhotoService(incidentService, storageService);
    }

    @Test
    void checksFirst_thenStores_thenSavesTheKeyInItsOwnTransaction() {
        when(storageService.store(content, 3, "image/png", null)).thenReturn(NEW_KEY);

        photoService.attachPhoto(1L, content, 3, "image/png", 5L, false);

        InOrder order = inOrder(incidentService, storageService);
        assertThatCode(() -> {
                    order.verify(incidentService).checkPhotoCanBeAttached(1L, 5L, false);
                    order.verify(storageService).store(content, 3, "image/png", null);
                    order.verify(incidentService).attachStoredPhoto(1L, NEW_KEY, 5L, false);
                })
                .as("check the incident, then store the file outside any transaction, then save the key in its own "
                        + "short transaction (#467 P2-6); see IncidentPhotoService.attachPhoto")
                .doesNotThrowAnyException();
    }

    @Test
    void aClosedIncidentIsRefused_beforeAnythingIsUploaded() {
        doThrow(new InvalidStateTransitionException("INVALID_INCIDENT_STATUS_TRANSITION", "closed"))
                .when(incidentService)
                .checkPhotoCanBeAttached(1L, 5L, false);

        assertThatThrownBy(() -> photoService.attachPhoto(1L, content, 3, "image/png", 5L, false))
                .as("a closed incident must not cost an upload; see IncidentPhotoService.attachPhoto")
                .isInstanceOf(InvalidStateTransitionException.class);
        verifyNoInteractions(storageService);
    }

    @Test
    void whenTheTransactionCannotStart_theStoredFileIsDeleted() {
        when(storageService.store(content, 3, "image/png", null)).thenReturn(NEW_KEY);
        when(incidentService.attachStoredPhoto(1L, NEW_KEY, 5L, false))
                .thenThrow(new CannotCreateTransactionException("no connection"));

        assertThatThrownBy(() -> photoService.attachPhoto(1L, content, 3, "image/png", 5L, false))
                .as("the error still reaches the client; see IncidentPhotoService.attachPhoto")
                .isInstanceOf(CannotCreateTransactionException.class);
        // No transaction started, so attachStoredPhoto's cleanup was never registered: this class deletes it.
        verify(
                        storageService,
                        description("no transaction -> no rollback cleanup, so IncidentPhotoService deletes the file"))
                .delete(NEW_KEY);
    }

    @Test
    void whenTheTransactionRollsBack_itsOwnCleanupDeletesTheFile_notThisClass() {
        when(storageService.store(content, 3, "image/png", null)).thenReturn(NEW_KEY);
        when(incidentService.attachStoredPhoto(1L, NEW_KEY, 5L, false))
                .thenThrow(new NotFoundException("INCIDENT_NOT_FOUND", "gone"));

        assertThatThrownBy(() -> photoService.attachPhoto(1L, content, 3, "image/png", 5L, false))
                .as("the error still reaches the client; see IncidentPhotoService.attachPhoto")
                .isInstanceOf(NotFoundException.class);
        // Deleting here too could race with an unknown commit outcome; the rollback cleanup does it
        // (IncidentServiceTest.Photo.anyFailureInsideTheTransaction_deletesTheNewFileAfterTheRollback).
        verify(storageService, never().description("after a rollback IncidentService deletes the file, not this class"))
                .delete(any());
    }

    @Test
    void loadsTheFile_afterReadingOnlyTheKey() {
        Resource file = new ByteArrayResource(new byte[] {1});
        when(incidentService.getPhotoKey(1L, 5L, false)).thenReturn(NEW_KEY);
        when(storageService.load(NEW_KEY)).thenReturn(file);

        IncidentPhoto photo = photoService.loadPhoto(1L, 5L, false);

        assertThat(photo.resource())
                .as(
                        "the file comes from storage by the key the short read returned; see IncidentPhotoService.loadPhoto")
                .isSameAs(file);
        assertThat(photo.contentType())
                .as("the type comes from the key's extension; see StorageService.contentTypeForKey")
                .isEqualTo("image/png");
    }

    @Test
    void aMissingPhoto_neverTouchesStorage() {
        when(incidentService.getPhotoKey(1L, 5L, false))
                .thenThrow(new NotFoundException("PHOTO_NOT_FOUND", "Photo was not found"));

        assertThatThrownBy(() -> photoService.loadPhoto(1L, 5L, false))
                .as("no photo is a 404 before any storage call; see IncidentService.getPhotoKey")
                .isInstanceOf(NotFoundException.class)
                .extracting("code")
                .isEqualTo("PHOTO_NOT_FOUND");
        verifyNoInteractions(storageService);
    }
}

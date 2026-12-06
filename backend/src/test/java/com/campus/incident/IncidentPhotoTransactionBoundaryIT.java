package com.campus.incident;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.campus.common.security.CurrentUser;
import com.campus.incident.service.IncidentService;
import com.campus.storage.api.StorageService;
import java.io.InputStream;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/**
 * Guards the point of #467 P2-6 (#493): the photo file must be stored, and read back (5 Dec bug hunt), with no
 * database transaction open, so a slow upload or download never holds a DB connection.
 *
 * <p>The real Spring beans and proxies from the HTTP request down to {@code StorageService.store}: the controller
 * and {@code IncidentPhotoService} are real, {@code IncidentService} (the transactional part, tested elsewhere) and
 * the storage are mocks, so nothing touches the database or the disk. Both checks are in one class on purpose: a
 * second class would mean a second Spring context (see {@code @DirtiesContext} below). No {@code @Transactional} on this class on
 * purpose: {@code IncidentFlowIT} runs inside a test transaction, so it can't see this. If someone later puts
 * {@code @Transactional} on {@code IncidentPhotoService} or on the controller, this test turns red.
 */
@SpringBootTest
@AutoConfigureMockMvc
// Its mocked beans give this class its own Spring context. Spring keeps every context (and its 10 database
// connections) until the end of the run, and one more pushed the full build over PostgreSQL's 100 connections:
// ReservationConcurrencyIT then failed with "remaining connection slots are reserved". Closing this context
// right after its one test gives the connections back.
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
class IncidentPhotoTransactionBoundaryIT {

    @Autowired
    MockMvc mockMvc;

    @MockitoBean
    IncidentService incidentService;

    @MockitoBean
    StorageService storageService;

    @MockitoBean
    CurrentUser currentUser;

    @Test
    @WithMockUser(roles = "STUDENT")
    void thePhotoIsStoredOutsideAnyDatabaseTransaction() throws Exception {
        when(currentUser.id()).thenReturn(1L);
        AtomicReference<Boolean> transactionDuringStore = new AtomicReference<>();
        when(storageService.store(any(InputStream.class), anyLong(), any(), any()))
                .thenAnswer(call -> {
                    transactionDuringStore.set(TransactionSynchronizationManager.isActualTransactionActive());
                    return "22222222-2222-2222-2222-222222222222.png";
                });

        // 200 first (#500 review): a 401/403 then shows as a status error, not as "store was not called".
        mockMvc.perform(multipart("/api/v1/incidents/100/photo")
                        .file(new MockMultipartFile("file", "crack.png", "image/png", new byte[] {1, 2, 3})))
                .andExpect(status().isOk());

        assertThat(transactionDuringStore.get())
                .as("StorageService.store must have been called by the upload; see IncidentPhotoService.attachPhoto")
                .isNotNull();
        assertThat(transactionDuringStore.get())
                .as("photo must be stored outside the DB transaction (#467 P2-6); see IncidentPhotoService.attachPhoto")
                .isFalse();
    }

    @Test
    @WithMockUser(roles = "STUDENT")
    void thePhotoIsLoadedOutsideAnyDatabaseTransaction() throws Exception {
        when(currentUser.id()).thenReturn(1L);
        when(incidentService.getPhotoKey(100L, 1L, false)).thenReturn("22222222-2222-2222-2222-222222222222.png");
        AtomicReference<Boolean> transactionDuringLoad = new AtomicReference<>();
        when(storageService.load("22222222-2222-2222-2222-222222222222.png")).thenAnswer(call -> {
            transactionDuringLoad.set(TransactionSynchronizationManager.isActualTransactionActive());
            return new ByteArrayResource(new byte[] {1, 2, 3});
        });

        mockMvc.perform(get("/api/v1/incidents/100/photo")).andExpect(status().isOk());

        assertThat(transactionDuringLoad.get())
                .as("StorageService.load must have been called by the photo view; see IncidentPhotoService.loadPhoto")
                .isNotNull();
        assertThat(transactionDuringLoad.get())
                .as(
                        "photo must be read outside the DB transaction (5 Dec bug hunt); see IncidentPhotoService.loadPhoto")
                .isFalse();
    }
}

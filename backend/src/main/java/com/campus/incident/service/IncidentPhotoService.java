package com.campus.incident.service;

import com.campus.incident.web.IncidentResponse;
import com.campus.storage.api.StorageService;
import java.io.InputStream;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.CannotCreateTransactionException;

/**
 * Photo upload for an incident (#364 §2, #467 P2-6), split in three steps so the slow part runs outside the
 * database transaction.
 *
 * <p>Bug fixed: {@code IncidentService.attachPhoto} was {@code @Transactional} and stored the file inside it,
 * so a 5 MB upload to S3 held a database connection for its whole duration; a few slow phone uploads at once
 * could use up the connection pool. Fix: this class has no transaction. It checks the incident (short read),
 * stores the file (no connection held), then {@link IncidentService#attachStoredPhoto} saves the key in a short
 * transaction.
 *
 * <p>It must be a second bean: a {@code @Transactional} method called from inside the same class skips the
 * Spring proxy, so it would not get a transaction at all.
 *
 * <p>StorageService checks the file: 400 INVALID_PHOTO_TYPE (not JPEG/PNG/WebP, empty, or the first bytes are not
 * really that type), 413 PHOTO_TOO_LARGE (over 5 MB). The client's file name is ignored on purpose: the type
 * comes from the Content-Type and the file's first bytes, so a renamed .html can't pass as a .png.
 */
@Slf4j
@Service
public class IncidentPhotoService {

    private final IncidentService incidentService;
    private final StorageService storageService;

    public IncidentPhotoService(IncidentService incidentService, StorageService storageService) {
        this.incidentService = incidentService;
        this.storageService = storageService;
    }

    public IncidentResponse attachPhoto(
            Long incidentId,
            InputStream content,
            long size,
            String contentType,
            Long requesterId,
            boolean requesterIsAdmin) {
        // A 404 or a closed incident is refused before anything is uploaded.
        incidentService.checkPhotoCanBeAttached(incidentId, requesterId, requesterIsAdmin);

        String newKey = storageService.store(content, size, contentType, null);
        try {
            return incidentService.attachStoredPhoto(incidentId, newKey, requesterId, requesterIsAdmin);
        } catch (CannotCreateTransactionException e) {
            // The transaction never started (e.g. no database connection), so attachStoredPhoto's own cleanup
            // was never registered: delete the file here, or no row would ever point to it. Every other failure
            // happens inside that transaction and its cleanup deletes the file after the rollback.
            deleteQuietly(newKey);
            throw e;
        }
    }

    private void deleteQuietly(String key) {
        try {
            storageService.delete(key);
        } catch (RuntimeException ex) {
            log.warn("Could not delete incident photo {}: {}", key, ex.getMessage());
        }
    }
}

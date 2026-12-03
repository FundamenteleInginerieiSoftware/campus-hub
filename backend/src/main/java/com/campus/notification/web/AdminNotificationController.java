package com.campus.notification.web;

import com.campus.notification.service.AdminNotificationService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * Admin-only endpoint for contacting a user via live notification and e-mail (#432).
 *
 * <p>Lives under {@code /api/v1/admin/**}, which Matei's {@code SecurityConfig} already restricts
 * to {@code ROLE_ADMIN}.
 */
@RestController
@RequestMapping("/api/v1/admin/notifications")
@RequiredArgsConstructor
@Tag(name = "Admin Notifications", description = "Admin actions for messaging users")
public class AdminNotificationController {

    private final AdminNotificationService adminNotificationService;

    @PostMapping("/users/{userId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(
            summary = "Send a message to a user",
            description =
                    "Sends a direct message to the specified user via NotificationService (live in-app toast + e-mail in prod) "
                            + "and records an ADMIN_MESSAGE_SENT audit entry. Admin only.")
    @ApiResponses({
        @ApiResponse(responseCode = "204", description = "Message sent and audited"),
        @ApiResponse(responseCode = "400", description = "Validation failed (blank or over-length subject/body)"),
        @ApiResponse(responseCode = "401", description = "Unauthorized (missing or invalid JWT)"),
        @ApiResponse(responseCode = "403", description = "Forbidden (admin role required)"),
        @ApiResponse(responseCode = "404", description = "Recipient user not found (USER_NOT_FOUND)")
    })
    public void sendMessageToUser(@PathVariable Long userId, @Valid @RequestBody AdminMessageRequest request) {
        adminNotificationService.sendMessageToUser(userId, request.subject(), request.body());
    }
}

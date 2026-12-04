package com.campus.notification.web;

import com.campus.common.paging.PageResponse;
import com.campus.notification.service.NotificationInboxService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * Logged-in user endpoints for the saved notification inbox (#411).
 *
 * <p>Every endpoint derives the user ID exclusively from {@code CurrentUser} (JWT), never from the
 * request path or body.
 */
@RestController
@RequestMapping("/api/v1/notifications")
@RequiredArgsConstructor
@Tag(name = "Notifications", description = "Saved in-app notification inbox for the logged-in user")
public class NotificationController {

    private final NotificationInboxService notificationInboxService;

    @GetMapping("/me")
    @Operation(
            summary = "List my saved notifications",
            description = "Returns a paginated list of the logged-in user's notifications, newest first.")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Page of saved notifications"),
        @ApiResponse(responseCode = "400", description = "Invalid page or size parameter (INVALID_PARAMETER)"),
        @ApiResponse(responseCode = "401", description = "Unauthorized")
    })
    public PageResponse<NotificationResponse> listMyNotifications(
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) {
        return notificationInboxService.listMyNotifications(page, size);
    }

    @GetMapping("/me/unread-count")
    @Operation(
            summary = "Count my unread notifications",
            description = "Returns the number of unread notifications for the logged-in user (drives the bell badge).")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Unread notification count"),
        @ApiResponse(responseCode = "401", description = "Unauthorized")
    })
    public UnreadCountResponse countMyUnread() {
        return new UnreadCountResponse(notificationInboxService.countMyUnread());
    }

    @PostMapping("/me/read-all")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(
            summary = "Mark all my notifications as read",
            description = "Marks every unread notification belonging to the logged-in user as read.")
    @ApiResponses({
        @ApiResponse(responseCode = "204", description = "All unread notifications marked as read"),
        @ApiResponse(responseCode = "401", description = "Unauthorized")
    })
    public void markAllMyNotificationsRead() {
        notificationInboxService.markAllMyNotificationsRead();
    }

    @PostMapping("/me/{id}/read")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(
            summary = "Mark one notification as read",
            description =
                    "Marks a single notification owned by the logged-in user as read (404 if missing or owned by another user).")
    @ApiResponses({
        @ApiResponse(responseCode = "204", description = "Notification marked as read"),
        @ApiResponse(responseCode = "401", description = "Unauthorized"),
        @ApiResponse(responseCode = "404", description = "Notification not found (NOTIFICATION_NOT_FOUND)")
    })
    public void markMyNotificationRead(@PathVariable Long id) {
        notificationInboxService.markMyNotificationRead(id);
    }
}

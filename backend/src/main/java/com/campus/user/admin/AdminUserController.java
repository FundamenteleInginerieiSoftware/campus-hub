package com.campus.user.admin;

import com.campus.common.paging.PageResponse;
import com.campus.user.api.Role;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

// Under /api/v1/admin/**, so SecurityConfig lets only ADMIN in (403 for students, 401 without a token).
// 401 and 403 are added to every admin endpoint by OpenApiConfig (#184), and it shows every 4xx with the
// ProblemDetail schema; only the user-admin errors are listed here, the same codes as api-contract §5 (#364 §4).
@RestController
@RequestMapping("/api/v1/admin/users")
@Tag(name = "Admin Users", description = "Search users, enable or disable accounts, change roles")
public class AdminUserController {

    private final AdminUserService adminUserService;

    public AdminUserController(AdminUserService adminUserService) {
        this.adminUserService = adminUserService;
    }

    @GetMapping
    @Operation(summary = "Search users by email or name, optionally filtered by role and enabled; newest first")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Page of users, newest first (ties by id)"),
        @ApiResponse(
                responseCode = "400",
                description =
                        "INVALID_PARAMETER: q over 100 characters (after trimming), page < 0, size outside 1-100, "
                                + "page * size too big, or an unknown role / enabled value")
    })
    public PageResponse<AdminUserResponse> search(
            @Parameter(description = "Part of the email or full name, max 100 characters")
                    @RequestParam(value = "q", required = false)
                    String q,
            @RequestParam(value = "role", required = false) Role role,
            @RequestParam(value = "enabled", required = false) Boolean enabled,
            @Parameter(description = "Page index, from 0") @RequestParam(value = "page", defaultValue = "0") int page,
            @Parameter(description = "Page size, 1 to 100") @RequestParam(value = "size", defaultValue = "20")
                    int size) {
        return adminUserService.search(q, role, enabled, page, size);
    }

    @GetMapping("/{id}")
    @Operation(summary = "One user")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "The user"),
        @ApiResponse(responseCode = "400", description = "INVALID_PARAMETER: the id is not a number"),
        @ApiResponse(responseCode = "404", description = "USER_NOT_FOUND")
    })
    public AdminUserResponse get(@PathVariable("id") Long id) {
        return adminUserService.get(id);
    }

    // No body. Disabling twice returns the user unchanged.
    @PostMapping("/{id}/disable")
    @Operation(summary = "Disable an account (not yourself, never the last admin); its token stops working at once")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Now disabled (already disabled: returned unchanged)"),
        @ApiResponse(responseCode = "400", description = "INVALID_PARAMETER: the id is not a number"),
        @ApiResponse(responseCode = "404", description = "USER_NOT_FOUND"),
        @ApiResponse(
                responseCode = "409",
                description = "CANNOT_MODIFY_SELF (your own account) or LAST_ADMIN_REQUIRED (the last enabled admin)")
    })
    public AdminUserResponse disable(@PathVariable("id") Long id) {
        return adminUserService.disable(id);
    }

    @PostMapping("/{id}/enable")
    @Operation(summary = "Enable a disabled account")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Now enabled (already enabled: returned unchanged)"),
        @ApiResponse(responseCode = "400", description = "INVALID_PARAMETER: the id is not a number"),
        @ApiResponse(responseCode = "404", description = "USER_NOT_FOUND")
    })
    public AdminUserResponse enable(@PathVariable("id") Long id) {
        return adminUserService.enable(id);
    }

    @PutMapping("/{id}/role")
    @Operation(summary = "Change the role (STUDENT or ADMIN); you cannot demote yourself or the last admin")
    @ApiResponses({
        @ApiResponse(
                responseCode = "200",
                description = "Role changed, it counts from the user's next request (same role: unchanged)"),
        @ApiResponse(
                responseCode = "400",
                description = "VALIDATION_FAILED (no role), MALFORMED_REQUEST (unknown role) or "
                        + "INVALID_PARAMETER (the id is not a number)"),
        @ApiResponse(responseCode = "404", description = "USER_NOT_FOUND"),
        @ApiResponse(
                responseCode = "409",
                description = "CANNOT_MODIFY_SELF (demoting yourself) or LAST_ADMIN_REQUIRED (the last enabled admin)")
    })
    public AdminUserResponse changeRole(@PathVariable("id") Long id, @Valid @RequestBody ChangeRoleRequest request) {
        return adminUserService.changeRole(id, request.role());
    }
}

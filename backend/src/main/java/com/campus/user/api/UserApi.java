package com.campus.user.api;

import java.util.Optional;

/**
 * The only way other modules read users. They never import {@code User} or {@code UserRepository}:
 * those are internal and may change. Calin's reservations and reassignment, Stefania's incidents and
 * the notifications use this interface; in unit tests, mock it with Mockito.
 */
public interface UserApi {

    /**
     * The user with this id. Used, for example, to find the e-mail address for a notification.
     *
     * @throws com.campus.common.error.NotFoundException with code {@code USER_NOT_FOUND} if no user
     *     has this id
     */
    UserSummary getById(Long id);

    /** {@code true} if a user with this id exists. Cheaper than {@link #getById} for a simple check. */
    boolean exists(Long id);

    /**
     * The user's current role, or empty if the user no longer exists or is disabled. Always read fresh
     * from the database, so a blocked account or a changed role counts at once: Calin's reservations
     * and Liviu's live stream re-check it (SecurityConfig uses {@link #findActiveRoleForTokenVersion}).
     */
    Optional<Role> findActiveRole(Long id);

    /**
     * Like {@link #findActiveRole}, but also empty when the token is older than the user's last
     * password change, so a stolen token stops working as soon as the victim changes the password.
     * Only Matei's SecurityConfig calls this, once per request with a token, instead of {@code
     * findActiveRole}: it is still one primary-key query.
     *
     * @param tokenVersion the token's "ver" claim, 0 when the token has none (issued before this check
     *     existed); it must equal the account's current token version, which every password change raises
     */
    Optional<Role> findActiveRoleForTokenVersion(Long id, int tokenVersion);

    /**
     * {@code true} if this user wants e-mails (the default). {@code false} if they switched e-mails
     * off, or if the user no longer exists (nobody to write to). Matei's {@code SesNotificationService}
     * asks before every e-mail; live notifications in the browser are sent either way.
     */
    boolean wantsEmailNotifications(Long id);
}

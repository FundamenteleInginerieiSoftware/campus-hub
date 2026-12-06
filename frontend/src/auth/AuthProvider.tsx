import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { fetchMe, login as loginRequest, type User } from '../api/auth.ts'
import { ApiError, setUnauthorizedHandler, tokenStorage } from '../api/client.ts'
import { AuthContext } from './useAuth.ts'

// Holds the logged-in user for the whole app. On startup, a token saved by an earlier visit is
// checked with GET /api/v1/users/me, so a reload keeps the user logged in.
export default function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(() => tokenStorage.get() !== null)
  const [startupError, setStartupError] = useState<unknown>(null)
  // Bug fixed (Matei's 5 Dec bug hunt on #467): the startup check of an old token (GET /users/me) could finish
  // after the user had already logged in on /login; its late 502 then set startupError and replaced the fresh
  // session with "Cannot reach the server". Every check, login and logout now takes a new number, and an answer
  // only counts if its number is still the latest one.
  const requestSeq = useRef(0)

  const logout = useCallback(() => {
    requestSeq.current += 1
    tokenStorage.clear()
    setUser(null)
    setStartupError(null)
  }, [])

  const checkSavedToken = useCallback(() => {
    const seq = ++requestSeq.current
    fetchMe()
      .then((me) => {
        if (seq !== requestSeq.current) return
        setUser(me)
        setStartupError(null)
      })
      .catch((err) => {
        if (seq !== requestSeq.current) return
        // 401: the token is really invalid; apiFetch has already forgotten it, so the login page shows.
        // Anything else (502 while the backend restarts, no network): keep the token and offer a retry.
        if (!(err instanceof ApiError && err.status === 401)) {
          setStartupError(err)
        }
      })
      .finally(() => {
        if (seq === requestSeq.current) setLoading(false)
      })
  }, [])

  useEffect(() => {
    // The API client calls this on a 401: the user disappears and RequireAuth shows the login page.
    setUnauthorizedHandler(() => setUser(null))

    if (tokenStorage.get() !== null) {
      checkSavedToken()
    }
  }, [checkSavedToken])

  // The "Try again" button on the error screen.
  const retry = useCallback(() => {
    setLoading(true)
    setStartupError(null)
    checkSavedToken()
  }, [checkSavedToken])

  const login = useCallback(async (email: string, password: string) => {
    const response = await loginRequest(email, password)
    // A startup check still running is now out of date: its answer must not touch this session.
    requestSeq.current += 1
    tokenStorage.set(response.accessToken)
    setUser(response.user)
    setStartupError(null)
    setLoading(false)
  }, [])

  const updateUser = useCallback((updated: User) => setUser(updated), [])

  const value = useMemo(
    () => ({ user, loading, startupError, retry, login, logout, updateUser }),
    [user, loading, startupError, retry, login, logout, updateUser],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

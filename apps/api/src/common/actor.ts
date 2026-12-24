/** The signed-in user. Reads run as this user, so Row Level Security applies. */
export interface Actor { id: string; authUserId: string; sessionId: string }

/** Reports a problem that must not fail the request. */
export type Report = (message: string, error: unknown) => void

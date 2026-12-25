import type { CallTicket } from '@app/contracts'
import { AccessToken, AgentDispatchClient, RoomAgentDispatch, RoomConfiguration, RoomServiceClient, TrackSource } from 'livekit-server-sdk'
import type { Report } from '../common/actor.js'
import { missingSettings } from './settings.js'

/** How long the room waits for a candidate who left. */
const RETURN_SECONDS = 5 * 60
const TOKEN_SECONDS = 10 * 60
/** Everyone else in a room is an interviewer. */
const CANDIDATE = 'candidate'

interface Settings {
  LIVEKIT_URL?: string; LIVEKIT_API_KEY?: string; LIVEKIT_API_SECRET?: string
  LIVEKIT_AGENT_NAME: string; INTERVIEWER_WAIT_SECONDS: number
}

const roomName = (interviewId: string) => `interview-${interviewId}`

/** The calls on LiveKit. Without its settings the API runs, and joining fails with a clear error. */
export class CallRooms {
  private readonly rooms: RoomServiceClient | null
  private readonly dispatches: AgentDispatchClient | null

  constructor(private readonly settings: Settings, private readonly report: Report) {
    const { LIVEKIT_URL: url, LIVEKIT_API_KEY: key, LIVEKIT_API_SECRET: secret } = settings
    const ready = url !== undefined && key !== undefined && secret !== undefined
    const address = url?.replace(/^ws/, 'http') ?? ''
    this.rooms = ready ? new RoomServiceClient(address, key, secret, { requestTimeout: 5 }) : null
    this.dispatches = ready ? new AgentDispatchClient(address, key, secret, { requestTimeout: 5 }) : null
  }

  /**
   * Lets this candidate join, and starts the interviewer with the room. Null when LiveKit does not answer.
   * The token allows the microphone only: no camera, no data messages. A second tab replaces the first.
   */
  async ticket(interviewId: string): Promise<CallTicket | null> {
    const { LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET, LIVEKIT_AGENT_NAME: agentName, INTERVIEWER_WAIT_SECONDS: waitSeconds } = this.settings
    if (!this.rooms || LIVEKIT_URL === undefined) {
      throw missingSettings(this.report, 'CALLS_NOT_CONFIGURED', 'Live calls are not set up on this server.', { LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET })
    }
    try {
      await this.closeWithoutInterviewer(this.rooms, interviewId)
    } catch (error) {
      this.report(`Could not look for the call of interview ${interviewId}`, error)
      return null
    }
    const token = new AccessToken(LIVEKIT_API_KEY, LIVEKIT_API_SECRET, { identity: CANDIDATE, ttl: TOKEN_SECONDS })
    token.addGrant({ room: roomName(interviewId), roomJoin: true, canPublish: true, canPublishSources: [TrackSource.MICROPHONE], canPublishData: false, canSubscribe: true })
    token.roomConfig = new RoomConfiguration({
      departureTimeout: RETURN_SECONDS,
      agents: [new RoomAgentDispatch({ agentName, metadata: JSON.stringify({ session_id: interviewId }) })],
    })
    return { url: LIVEKIT_URL, token: await token.toJwt(), waitSeconds }
  }

  /** Ends the call. If this fails, the call ends by its own time limit. */
  async end(interviewId: string): Promise<void> {
    if (!this.rooms) return
    await this.close(this.rooms, interviewId).catch((e: unknown) => this.report(`Could not end the call of interview ${interviewId}`, e))
  }

  /**
   * LiveKit starts an interviewer only together with a room. So a room whose interviewer
   * never came or has gone is closed, and the candidate joins a new one.
   */
  private async closeWithoutInterviewer(rooms: RoomServiceClient, interviewId: string): Promise<void> {
    const [room] = await rooms.listRooms([roomName(interviewId)])
    if (!room) return
    // Asked before the people, so that an interviewer who joins in between is not taken for one who left.
    const came = await this.interviewerCame(room.name)
    const people = await rooms.listParticipants(room.name)
    if (people.some((p) => p.identity !== CANDIDATE)) return
    const mayStillCome = !came && Date.now() - Number(room.creationTimeMs) < this.settings.INTERVIEWER_WAIT_SECONDS * 1000
    if (!mayStillCome) await this.close(rooms, interviewId)
  }

  /** LiveKit lists the job of an interviewer who joined, and never marks it as ended. */
  private async interviewerCame(room: string): Promise<boolean> {
    const dispatches = await this.dispatches?.listDispatch(room) ?? []
    return dispatches.some((dispatch) => (dispatch.state?.jobs.length ?? 0) > 0)
  }

  private async close(rooms: RoomServiceClient, interviewId: string): Promise<void> {
    try {
      await rooms.deleteRoom(roomName(interviewId))
    } catch (error) {
      if ((error as { status?: unknown }).status !== 404) throw error
    }
  }
}

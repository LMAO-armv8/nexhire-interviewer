import { randomUUID } from 'node:crypto'
import type { CallTicket } from '@app/contracts'
import { AccessToken, AgentDispatchClient, type Room, RoomAgentDispatch, RoomConfiguration, RoomServiceClient, TrackSource } from 'livekit-server-sdk'
import type { Report } from '../common/actor.js'
import { missingSettings } from './settings.js'

/** How long the room waits for a candidate who left. */
const RETURN_SECONDS = 5 * 60
const TOKEN_SECONDS = 10 * 60
/** An interviewer who started joins well within this time. On LiveKit Cloud it took up to 6 seconds. */
const JOIN_SECONDS = 15
/** Everyone else in a room is an interviewer. */
const CANDIDATE = 'candidate'

interface Settings {
  LIVEKIT_URL?: string; LIVEKIT_API_KEY?: string; LIVEKIT_API_SECRET?: string
  LIVEKIT_AGENT_NAME: string; INTERVIEWER_WAIT_SECONDS: number
}

/**
 * Every new call gets a name of its own. LiveKit Cloud often sends no interviewer into a room
 * whose name was used by a room closed shortly before.
 */
const callPrefix = (interviewId: string) => `interview-${interviewId}-`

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
    let room: string
    try {
      room = await this.usableRoom(this.rooms, interviewId) ?? `${callPrefix(interviewId)}${randomUUID().slice(0, 8)}`
    } catch (error) {
      this.report(`Could not look for the call of interview ${interviewId}`, error)
      return null
    }
    const token = new AccessToken(LIVEKIT_API_KEY, LIVEKIT_API_SECRET, { identity: CANDIDATE, ttl: TOKEN_SECONDS })
    token.addGrant({ room, roomJoin: true, canPublish: true, canPublishSources: [TrackSource.MICROPHONE], canPublishData: false, canSubscribe: true })
    token.roomConfig = new RoomConfiguration({
      departureTimeout: RETURN_SECONDS,
      agents: [new RoomAgentDispatch({ agentName, metadata: JSON.stringify({ session_id: interviewId }) })],
    })
    return { url: LIVEKIT_URL, token: await token.toJwt(), waitSeconds }
  }

  /** Ends the call. If this fails, the call ends by its own time limit. */
  async end(interviewId: string): Promise<void> {
    if (!this.rooms) return
    try {
      for (const room of await this.roomsOf(this.rooms, interviewId)) await this.close(this.rooms, room.name)
    } catch (error) {
      this.report(`Could not end the call of interview ${interviewId}`, error)
    }
  }

  /** LiveKit finds rooms only by their full name. There are never many. */
  private async roomsOf(rooms: RoomServiceClient, interviewId: string): Promise<Room[]> {
    return (await rooms.listRooms()).filter((room) => room.name.startsWith(callPrefix(interviewId)))
  }

  /**
   * LiveKit starts an interviewer only together with a room. So a room whose interviewer
   * never came or has gone is closed, and the candidate joins a new one.
   */
  private async usableRoom(rooms: RoomServiceClient, interviewId: string): Promise<string | undefined> {
    let usable: string | undefined
    for (const room of await this.roomsOf(rooms, interviewId)) {
      if (!usable && await this.hasInterviewer(rooms, room)) usable = room.name
      else await this.close(rooms, room.name)
    }
    return usable
  }

  /** Also true while one may still come. */
  private async hasInterviewer(rooms: RoomServiceClient, room: Room): Promise<boolean> {
    const people = await rooms.listParticipants(room.name)
    if (people.some((p) => p.identity !== CANDIDATE)) return true
    const mayStillCome = Date.now() - Number(room.creationTimeMs) < this.settings.INTERVIEWER_WAIT_SECONDS * 1000
    return mayStillCome && !(await this.interviewerShouldBeHere(room.name))
  }

  /**
   * True when an interviewer started long enough ago to have joined. One who is missing then has left.
   * The end of a job is no sign: LiveKit Cloud reports it, but a LiveKit server of one's own does not.
   */
  private async interviewerShouldBeHere(room: string): Promise<boolean> {
    const dispatches = await this.dispatches?.listDispatch(room) ?? []
    const started = dispatches.flatMap((dispatch) => dispatch.state?.jobs ?? []).map((job) => Number(job.state?.startedAt ?? 0n) / 1e6)
    return started.some((time) => time > 0 && Date.now() - time > JOIN_SECONDS * 1000)
  }

  private async close(rooms: RoomServiceClient, room: string): Promise<void> {
    try {
      await rooms.deleteRoom(room)
    } catch (error) {
      if ((error as { status?: unknown }).status !== 404) throw error
    }
  }
}

'use client'
import type { CallTicket } from '@app/contracts'
import type { LocalTrackPublication, RemoteTrack, Room } from 'livekit-client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { api, ApiError, messageOf } from '@/lib/api'

/**
 * `waiting`: the interviewer is joining. `missing`: nobody joined in time. `returning`: the interviewer
 * dropped out, and another one is called. `left`: that did not help. `lost`: our own connection is gone. `replaced`: another tab took over.
 * `refused`: no call can be started now. `over`: the interview has ended.
 */
export type CallState = 'idle' | 'waiting' | 'returning' | 'talking' | 'reconnecting' | 'missing' | 'left' | 'lost' | 'replaced' | 'refused' | 'over'

/** At a normal end the interviewer closes the room, and may be seen leaving a moment before. */
const GOODBYE_MS = 3000
/** How often another interviewer is called without a click. One who stayed for a while counts as a success. */
const RETURNS = 3
const STAYED_MS = 30_000
const CAPTIONS = 'lk.transcription'
const ACTIVITY = 'lk.agent.state'

/** The last words of both sides, as they are spoken. */
export interface Captions { interviewer: string; candidate: string }
const SILENCE: Captions = { interviewer: '', candidate: '' }

interface Options {
  interviewId: string
  /** The call sends a copy of its microphone, so a recording that stops does not silence the candidate. */
  camera: MediaStream | null
  /** Gets the sound of every interviewer. */
  onVoice: (voice: MediaStream) => void
}

/** The live call with the interviewer. */
export function useCall({ interviewId, camera, onVoice }: Options) {
  const [state, setState] = useState<CallState>('idle')
  const [error, setError] = useState<string | null>(null)
  const [captions, setCaptions] = useState(SILENCE)
  /** What the interviewer does: `speaking`, `listening` or `thinking`. */
  const [activity, setActivity] = useState('')
  const returns = useRef(0)
  const room = useRef<Room | null>(null)
  const microphone = useRef<MediaStreamTrack | null>(null)
  const sent = useRef<LocalTrackPublication | null>(null)
  const timer = useRef<number | undefined>(undefined)

  const hangUp = useCallback(async () => {
    window.clearTimeout(timer.current)
    const current = room.current
    room.current = null
    sent.current = null
    current?.removeAllListeners()
    await current?.disconnect(false)
  }, [])

  const sendMicrophone = useCallback(async () => {
    const { current: to } = room
    const { current: track } = microphone
    if (!to || !track) return
    if (sent.current?.track) { await sent.current.track.replaceTrack(track, true); return }
    const { Track } = await import('livekit-client')
    sent.current = await to.localParticipant.publishTrack(track, { source: Track.Source.Microphone })
  }, [])

  useEffect(() => {
    const [track] = camera?.getAudioTracks() ?? []
    if (!track) return
    const earlier = microphone.current
    microphone.current = track.clone()
    // Before the call is connected there is nothing to replace, and `connect` sends the track.
    if (sent.current) void sendMicrophone().catch(() => setState('lost')).finally(() => earlier?.stop())
    else earlier?.stop()
  }, [camera, sendMicrophone])

  const leave = useCallback(async () => {
    await hangUp()
    microphone.current?.stop()
    setState('idle')
  }, [hangUp])
  useEffect(() => () => { void hangUp().then(() => microphone.current?.stop()) }, [hangUp])

  const connect = useCallback(async function again(coming: 'waiting' | 'returning' = 'waiting'): Promise<void> {
    setError(null)
    setState(coming)
    setActivity('')
    if (coming === 'waiting') returns.current = 0
    await hangUp()
    let ticket: CallTicket
    try {
      ticket = await api<CallTicket>('POST', `/interviews/${interviewId}/call`)
    } catch (e) {
      if (e instanceof ApiError && e.code === 'INTERVIEW_CLOSED') { setState('over'); return }
      setError(messageOf(e))
      setState('refused')
      return
    }
    const { DisconnectReason, Room, RoomEvent, Track } = await import('livekit-client')
    const call = new Room()
    room.current = call
    const later = (ms: number, next: CallState) => {
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => setState(next), ms)
    }
    let arrived = 0
    const talking = () => {
      window.clearTimeout(timer.current)
      arrived ||= Date.now()
      setState('talking')
    }
    const gone = () => {
      if (Date.now() - arrived > STAYED_MS) returns.current = 0
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => {
        if (returns.current++ < RETURNS) void again('returning')
        else setState('left')
      }, GOODBYE_MS)
    }
    // Every sentence of the candidate is sent again and again while it grows. An answer has several.
    const said = new Map<string, string>()
    let newest = ''
    call.registerTextStreamHandler(CAPTIONS, (reader, { identity }) => {
      const segment = reader.info.attributes?.['lk.segment_id'] ?? reader.info.id
      const candidate = identity === call.localParticipant.identity
      if (!candidate) { newest = segment; said.clear() }
      void (async () => {
        let text = ''
        for await (const piece of reader) {
          text += piece
          if (room.current !== call) return
          if (candidate) {
            said.set(segment, text)
            setCaptions((c) => ({ ...c, candidate: [...said.values()].join(' ') }))
          } else if (segment === newest) setCaptions({ interviewer: text, candidate: '' })
        }
      })().catch(() => undefined)
    })
    // Everyone else in the room is an interviewer.
    const update = () => {
      if (call.remoteParticipants.size > 0) talking()
      else { setState(coming); later(ticket.waitSeconds * 1000, 'missing') }
    }
    call
      .on(RoomEvent.ParticipantConnected, talking)
      .on(RoomEvent.ParticipantDisconnected, gone)
      .on(RoomEvent.ParticipantAttributesChanged, (_changed, who) => { if (who !== call.localParticipant) setActivity(who.attributes[ACTIVITY] ?? '') })
      .on(RoomEvent.TrackSubscribed, (track: RemoteTrack) => {
        if (track.kind !== Track.Kind.Audio) return
        track.attach()
        onVoice(new MediaStream([track.mediaStreamTrack]))
      })
      .on(RoomEvent.TrackUnsubscribed, (track: RemoteTrack) => { track.detach() })
      .on(RoomEvent.Reconnecting, () => setState('reconnecting'))
      .on(RoomEvent.Reconnected, update)
      .on(RoomEvent.Disconnected, (reason) => {
        window.clearTimeout(timer.current)
        const closed = reason === DisconnectReason.ROOM_DELETED || reason === DisconnectReason.ROOM_CLOSED
        // A room without an interviewer is also closed when a second tab starts a new one.
        setState((s) => (closed && s === 'talking' ? 'over' : reason === DisconnectReason.DUPLICATE_IDENTITY ? 'replaced' : 'lost'))
      })
    try {
      await call.connect(ticket.url, ticket.token)
      update()
      await call.startAudio()
      await sendMicrophone()
    } catch {
      // Another attempt, or leaving the page, has replaced this one.
      if (room.current !== call) return
      await hangUp()
      setError('We cannot start a call right now. Please come back later. Your interview stays open.')
      setState('refused')
    }
  }, [interviewId, onVoice, hangUp, sendMicrophone])

  return { state, error, captions, activity, connect, leave }
}

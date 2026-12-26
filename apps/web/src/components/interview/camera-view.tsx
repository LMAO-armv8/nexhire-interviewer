'use client'
import { useEffect, useRef } from 'react'

/** The candidate's own picture, like in a mirror. */
export function CameraView({ stream }: { stream: MediaStream }) {
  const video = useRef<HTMLVideoElement>(null)
  useEffect(() => { if (video.current) video.current.srcObject = stream }, [stream])
  return <video ref={video} autoPlay muted playsInline aria-label="Your camera" className="absolute size-full -scale-x-100 object-cover" />
}

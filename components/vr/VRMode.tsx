"use client"

import { Suspense, useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react"
import { Canvas, useFrame, type ThreeEvent } from "@react-three/fiber"
import { Text, PerspectiveCamera, OrbitControls, useGLTF } from "@react-three/drei"
import { XR, createXRStore } from "@react-three/xr"
import { useLocalParticipant, useParticipants, useRoomContext, useTracks } from "@livekit/components-react"
import { Track, type Participant } from "livekit-client"
import * as THREE from "three"
import { clone as cloneSkeleton } from "three/examples/jsm/utils/SkeletonUtils.js"
import { useMeetStore, type WhiteboardPoint, type WhiteboardStroke } from "@/store/meetStore"

const xrStore = createXRStore()

type Vec3 = [number, number, number]
type DeskPlacement = { pos: Vec3; rotation: number }

const WHITEBOARD_CANVAS_WIDTH = 1280
const WHITEBOARD_CANVAS_HEIGHT = 720

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value))
}

function drawWhiteboardSurface(canvas: HTMLCanvasElement, text: string, strokes: WhiteboardStroke[]) {
  const ctx = canvas.getContext("2d")
  if (!ctx) return

  const width = canvas.width
  const height = canvas.height

  ctx.clearRect(0, 0, width, height)
  ctx.fillStyle = "#f8fafc"
  ctx.fillRect(0, 0, width, height)

  ctx.strokeStyle = "#e2e8f0"
  ctx.lineWidth = 1
  for (let y = 0; y <= height; y += 56) {
    ctx.beginPath()
    ctx.moveTo(0, y)
    ctx.lineTo(width, y)
    ctx.stroke()
  }

  for (const stroke of strokes) {
    if (!stroke?.points || stroke.points.length < 2) continue
    ctx.beginPath()
    const start = stroke.points[0]
    ctx.moveTo(start.x * width, start.y * height)
    for (let i = 1; i < stroke.points.length; i++) {
      const p = stroke.points[i]
      ctx.lineTo(p.x * width, p.y * height)
    }
    ctx.strokeStyle = stroke.color || "#111827"
    ctx.lineWidth = Math.max(1, stroke.width || 3)
    ctx.lineJoin = "round"
    ctx.lineCap = "round"
    ctx.stroke()
  }

  const trimmed = text.trim()
  if (trimmed) {
    const panelWidth = 430
    const panelHeight = 200
    const panelX = width - panelWidth - 24
    const panelY = 24

    ctx.fillStyle = "rgba(15,23,42,0.86)"
    ctx.fillRect(panelX, panelY, panelWidth, panelHeight)

    ctx.fillStyle = "#e2e8f0"
    ctx.font = "600 22px sans-serif"
    ctx.fillText("Teacher Notes", panelX + 16, panelY + 36)

    ctx.fillStyle = "#f8fafc"
    ctx.font = "18px sans-serif"
    const lines = trimmed.split("\n")
    let lineY = panelY + 68
    for (const line of lines.slice(0, 6)) {
      ctx.fillText(line.slice(0, 46), panelX + 16, lineY)
      lineY += 26
    }
  }
}

function stableJitter(seed: string, amplitude: number): number {
  const normalized = hashString(seed) * 2 - 1
  return normalized * amplitude
}

function buildStudentDeskLayout(studentIds: string[]): DeskPlacement[] {
  if (studentIds.length === 0) return []

  const radius = 3.2
  const angleSpan = Math.PI * 0.75
  const startAngle = -angleSpan / 2 + Math.PI / 2

  return studentIds.map((id, i) => {
    const angle = startAngle + (angleSpan * i) / Math.max(1, studentIds.length - 1)

    const jitterX = stableJitter(`${id}:x`, 0.2)
    const jitterZ = stableJitter(`${id}:z`, 0.15)
    const jitterY = stableJitter(`${id}:y`, 0.04)
    const jitterRot = stableJitter(`${id}:r`, 0.105)

    const x = Math.cos(angle) * radius + jitterX
    const z = Math.sin(angle) * radius - 0.8 + jitterZ
    const y = 0.75 + jitterY

    return { pos: [x, y, z], rotation: jitterRot }
  })
}

function useTrackVideoTexture(participant: Participant, source: Track.Source) {
  const tracks = useTracks([{ source, withPlaceholder: false }], { onlySubscribed: false }).filter(
    (t) => t.participant.identity === participant.identity,
  )
  const active = tracks[0]
  const [texture, setTexture] = useState<THREE.VideoTexture | null>(null)

  useEffect(() => {
    const track = active?.publication?.track
    if (!track?.mediaStreamTrack) {
      setTexture(null)
      return
    }

    const video = document.createElement("video")
    video.muted = true
    video.playsInline = true
    video.autoplay = true
    video.srcObject = new MediaStream([track.mediaStreamTrack])
    void video.play().catch(() => {})

    const tex = new THREE.VideoTexture(video)
    tex.colorSpace = THREE.SRGBColorSpace
    tex.generateMipmaps = false
    setTexture(tex)

    return () => {
      video.pause()
      video.srcObject = null
      tex.dispose()
      setTexture(null)
    }
  }, [active?.publication?.trackSid])

  return texture
}

function RiggedAvatar({
  participant,
  position,
  isTeacher,
  isLocal,
  isHandRaised,
  isMuted,
  name,
  riggedAvatarUrl,
}: {
  participant: Participant
  position: Vec3
  isTeacher: boolean
  isLocal: boolean
  isHandRaised: boolean
  isMuted: boolean
  name: string
  riggedAvatarUrl: string
}) {
  const gltf = useGLTF(riggedAvatarUrl)
  const avatarScene = useMemo(() => cloneSkeleton(gltf.scene) as THREE.Group, [gltf.scene, participant.identity])

  const rootRef = useRef<THREE.Group>(null)
  const speechSmoothRef = useRef(0)
  const gazeRef = useRef(0)

  const bones = useMemo(() => {
    const findBone = (keys: string[]): THREE.Object3D | null => {
      let found: THREE.Object3D | null = null
      avatarScene.traverse((obj) => {
        if (found) return
        if (!(obj as any).isBone) return
        const n = obj.name.toLowerCase()
        if (keys.some((k) => n.includes(k))) {
          found = obj
        }
      })
      return found
    }

    return {
      spine: findBone(["spine", "chest", "upperchest"]),
      neck: findBone(["neck"]),
      head: findBone(["head"]),
      rightArm: findBone(["upperarm_r", "rightarm", "arm_r", "r_upperarm", "rightshoulder"]),
      jaw: findBone(["jaw", "mouth"]),
    }
  }, [avatarScene])

  useEffect(() => {
    avatarScene.traverse((obj) => {
      const mesh = obj as THREE.Mesh
      if ((mesh as any).isMesh) {
        mesh.castShadow = true
        mesh.receiveShadow = true
        if (mesh.material) {
          const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
          for (const m of materials) {
            ;(m as THREE.Material).needsUpdate = true
          }
        }
      }
    })
  }, [avatarScene])

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime()
    const audioLevel = Math.max(0, Math.min(1, (participant as any)?.audioLevel ?? 0))
    const speakingBoost = participant.isSpeaking ? Math.max(0.16, audioLevel) : audioLevel * 0.35
    speechSmoothRef.current = THREE.MathUtils.lerp(speechSmoothRef.current, isMuted ? 0 : speakingBoost, 0.2)
    gazeRef.current = THREE.MathUtils.lerp(gazeRef.current, Math.sin(t * 0.3) * 0.11, 0.08)

    if (rootRef.current) {
      const target = new THREE.Vector3(position[0], position[1] - 0.8, position[2])
      rootRef.current.position.lerp(target, 0.2)
      rootRef.current.rotation.y = THREE.MathUtils.lerp(rootRef.current.rotation.y, Math.sin(t * 0.12) * 0.08, 0.06)
    }

    if (bones.spine) {
      bones.spine.rotation.z = Math.sin(t * 0.7) * 0.035
      bones.spine.rotation.x = Math.sin(t * 0.6) * 0.02
    }
    if (bones.neck) {
      bones.neck.rotation.y = gazeRef.current
    }
    if (bones.head) {
      bones.head.rotation.x = Math.sin(t * 0.55) * 0.06
      bones.head.rotation.y = gazeRef.current * 0.5
    }
    if (bones.rightArm) {
      const targetRaise = isHandRaised ? -1.2 : -0.1
      bones.rightArm.rotation.z = THREE.MathUtils.lerp(bones.rightArm.rotation.z, targetRaise, 0.12)
      bones.rightArm.rotation.x = THREE.MathUtils.lerp(
        bones.rightArm.rotation.x,
        isHandRaised ? Math.sin(t * 2) * 0.12 : 0,
        0.12,
      )
    }
    if (bones.jaw) {
      bones.jaw.rotation.x = THREE.MathUtils.lerp(bones.jaw.rotation.x, speechSmoothRef.current * 0.35, 0.2)
    }
  })

  return (
    <group ref={rootRef} position={[position[0], position[1] - 0.8, position[2]]}>
      <primitive object={avatarScene} scale={1.02} />

      <Text
        position={[0, -0.08, 0]}
        fontSize={0.06}
        color="#1f2937"
        anchorX="center"
        anchorY="middle"
        maxWidth={0.9}
      >
        {name.slice(0, 18)}{isLocal ? " (You)" : ""}
      </Text>

      {isTeacher && (
        <Text position={[0, 1.92, 0]} fontSize={0.055} color="#1e40af" anchorX="center" anchorY="middle" fontWeight="bold">
          Instructor
        </Text>
      )}

      {isHandRaised && (
        <group position={[0.4, 1.7, 0]}>
          <mesh>
            <sphereGeometry args={[0.12, 12, 12]} />
            <meshStandardMaterial color="#fbbf24" roughness={0.4} />
          </mesh>
          <Text position={[0, 0, 0.13]} fontSize={0.12} color="#ffffff" anchorX="center" anchorY="middle">
            ✋
          </Text>
        </group>
      )}

      {isMuted && (
        <group position={[-0.4, 1.7, 0]}>
          <mesh>
            <sphereGeometry args={[0.12, 12, 12]} />
            <meshStandardMaterial color="#ef4444" roughness={0.4} />
          </mesh>
          <Text position={[0, 0, 0.13]} fontSize={0.11} color="#ffffff" anchorX="center" anchorY="middle">
            🔇
          </Text>
        </group>
      )}
    </group>
  )
}

function RiggedOrProceduralCharacter({
  participant,
  position,
  isTeacher,
  isLocal,
  riggedAvatarUrl,
}: {
  participant: Participant
  position: Vec3
  isTeacher: boolean
  isLocal: boolean
  riggedAvatarUrl: string | null
}) {
  const { participants: storeParticipants } = useMeetStore()
  const storeP = storeParticipants.get(participant.identity)
  const isHandRaised = storeP?.isHandRaised ?? false
  const isMuted = participant.isMicrophoneEnabled === false
  const name = participant.name || participant.identity

  if (riggedAvatarUrl) {
    return (
      <RiggedAvatar
        participant={participant}
        position={position}
        isTeacher={isTeacher}
        isLocal={isLocal}
        isHandRaised={isHandRaised}
        isMuted={isMuted}
        name={name}
        riggedAvatarUrl={riggedAvatarUrl}
      />
    )
  }

  return <VRCharacter participant={participant} position={position} isTeacher={isTeacher} isLocal={isLocal} />
}

function VRCharacter({
  participant,
  position,
  isTeacher,
  isLocal,
}: {
  participant: Participant
  position: Vec3
  isTeacher: boolean
  isLocal: boolean
}) {
  const faceTexture = useTrackVideoTexture(participant, Track.Source.Camera)
  const { participants: storeParticipants } = useMeetStore()
  const storeP = storeParticipants.get(participant.identity)
  const isHandRaised = storeP?.isHandRaised ?? false
  const isMuted = participant.isMicrophoneEnabled === false
  const name = participant.name || participant.identity

  // Get outfit color based on identity hash
  const outfitColor = isTeacher ? "#1e3a8a" : getOutfitColor(participant.identity)
  const skinTone = getSkinTone(participant.identity)
  const hairColor = getHairColor(participant.identity)
  const topColor = adjustColor(outfitColor, -0.05, 0.02)
  const pantsColor = adjustColor(outfitColor, -0.25, -0.18)
  const shoeColor = adjustColor(pantsColor, -0.2, -0.1)
  const eyeColor = "#ffffff"
  const irisColor = getIrisColor(participant.identity)

  // Animation refs for idle mannerisms
  const pelvisRef = useRef<THREE.Group>(null)
  const torsoRef = useRef<THREE.Group>(null)
  const headRef = useRef<THREE.Group>(null)
  const armLeftRef = useRef<THREE.Group>(null)
  const armRightRef = useRef<THREE.Group>(null)
  const legLeftRef = useRef<THREE.Group>(null)
  const legRightRef = useRef<THREE.Group>(null)
  const eyeGroupRef = useRef<THREE.Group>(null)
  const leftPupilRef = useRef<THREE.Mesh>(null)
  const rightPupilRef = useRef<THREE.Mesh>(null)
  const mouthRef = useRef<THREE.Mesh>(null)
  const browLeftRef = useRef<THREE.Mesh>(null)
  const browRightRef = useRef<THREE.Mesh>(null)
  const rootRef = useRef<THREE.Group>(null)

  // Idle state tracking
  const [isIdle, setIsIdle] = useState(false)
  const lastPositionRef = useRef<Vec3>([position[0], position[1], position[2]])
  const idleTimeRef = useRef(0)
  const avatarIdHashRef = useRef(hashString(participant.identity))
  const speechSmoothRef = useRef(0)
  const gazeTargetRef = useRef<[number, number]>([0, 0])
  const nextGazeShiftRef = useRef(0)

  // Detect idle state (no movement for 2+ seconds)
  useEffect(() => {
    const distance = Math.sqrt(
      Math.pow(position[0] - lastPositionRef.current[0], 2) +
      Math.pow(position[1] - lastPositionRef.current[1], 2) +
      Math.pow(position[2] - lastPositionRef.current[2], 2)
    )

    if (distance > 0.15) {
      idleTimeRef.current = 0
      setIsIdle(false)
    } else {
      idleTimeRef.current += 16 // ~60 FPS = 16ms per frame
      if (idleTimeRef.current > 2000) {
        setIsIdle(true)
      }
    }

    lastPositionRef.current = [position[0], position[1], position[2]]
  }, [position])

  // Animation frame loop for idle mannerisms
  useFrame(({ clock }) => {
    const elapsed = clock.getElapsedTime()
    const baseFrequencyVariation = avatarIdHashRef.current * 0.2 // 0-0.2 variation per avatar
    const audioLevel = Math.max(0, Math.min(1, (participant as any)?.audioLevel ?? 0))
    const speakingBoost = participant.isSpeaking ? Math.max(0.14, audioLevel) : audioLevel * 0.35
    const speechTarget = isMuted ? 0 : speakingBoost
    speechSmoothRef.current = THREE.MathUtils.lerp(speechSmoothRef.current, speechTarget, 0.22)

    if (elapsed > nextGazeShiftRef.current) {
      gazeTargetRef.current = [(Math.random() - 0.5) * 0.03, (Math.random() - 0.5) * 0.018]
      nextGazeShiftRef.current = elapsed + 0.65 + Math.random() * 1.35
    }

    const [gazeX, gazeY] = gazeTargetRef.current

    if (rootRef.current) {
      const target = new THREE.Vector3(position[0], position[1], position[2])
      rootRef.current.position.lerp(target, 0.18)

      const deltaX = target.x - rootRef.current.position.x
      const deltaZ = target.z - rootRef.current.position.z
      if (Math.hypot(deltaX, deltaZ) > 0.01) {
        const targetYaw = Math.atan2(deltaX, deltaZ)
        rootRef.current.rotation.y = THREE.MathUtils.lerp(rootRef.current.rotation.y, targetYaw, 0.1)
      }
    }

    // Reset animations when not idle
    if (!isIdle) {
      if (pelvisRef.current) {
        pelvisRef.current.position.y = 0
      }
      if (torsoRef.current) {
        torsoRef.current.scale.y = 1
        torsoRef.current.rotation.z = 0
      }
      if (headRef.current) {
        headRef.current.rotation.x = 0
        headRef.current.rotation.y = 0
      }
      if (armLeftRef.current) {
        armLeftRef.current.rotation.x = 0
      }
      if (armRightRef.current) {
        armRightRef.current.rotation.x = 0
      }
      if (legLeftRef.current) {
        legLeftRef.current.rotation.x = 0
      }
      if (legRightRef.current) {
        legRightRef.current.rotation.x = 0
      }
      if (eyeGroupRef.current) {
        eyeGroupRef.current.scale.y = 1
      }
      if (leftPupilRef.current) {
        leftPupilRef.current.position.x = -0.08 + gazeX
        leftPupilRef.current.position.y = 0.04 + gazeY
      }
      if (rightPupilRef.current) {
        rightPupilRef.current.position.x = 0.08 + gazeX
        rightPupilRef.current.position.y = 0.04 + gazeY
      }
      if (mouthRef.current) {
        mouthRef.current.scale.y = 1 + speechSmoothRef.current * 2.1
      }
      if (browLeftRef.current) {
        browLeftRef.current.position.y = 0.16 + speechSmoothRef.current * 0.02
      }
      if (browRightRef.current) {
        browRightRef.current.position.y = 0.16 + speechSmoothRef.current * 0.02
      }

      const walkPhase = Math.sin(elapsed * 7)
      if (pelvisRef.current) {
        pelvisRef.current.position.y = Math.abs(walkPhase) * 0.02
      }
      if (legLeftRef.current) {
        legLeftRef.current.rotation.x = walkPhase * 0.18
      }
      if (legRightRef.current) {
        legRightRef.current.rotation.x = -walkPhase * 0.18
      }
      if (armLeftRef.current) {
        armLeftRef.current.rotation.x = -walkPhase * 0.12
      }
      if (armRightRef.current && !isHandRaised) {
        armRightRef.current.rotation.x = walkPhase * 0.12
      }
      return
    }

    // BREATHING ANIMATION (0.6 Hz)
    if (torsoRef.current) {
      const breathIntensity = Math.sin(elapsed * 0.6 * Math.PI * 2) * 0.02
      torsoRef.current.scale.y = 1 + breathIntensity
    }

    // SHOULDER SWAYING (0.4 Hz)
    if (torsoRef.current) {
      const swayAmount = Math.sin(elapsed * 0.4 * Math.PI * 2) * 0.035
      torsoRef.current.rotation.z = swayAmount
    }

    // HEAD NODDING (0.5 Hz with per-avatar randomization)
    if (headRef.current) {
      const frequency = 0.5 * (0.9 + baseFrequencyVariation)
      const nodAmount = Math.sin(elapsed * frequency * Math.PI * 2) * 0.087 // ±5°
      headRef.current.rotation.x = nodAmount
      headRef.current.rotation.y = Math.sin(elapsed * 0.22) * 0.09
    }

    // HAND RAISED GESTURE with wave
    if (isHandRaised && armRightRef.current) {
      const baseRotation = Math.PI / 2 // 90 degrees up
      const waveAmount = Math.sin(elapsed * 2) * 0.175 // ±10° wave
      armRightRef.current.rotation.z = baseRotation + waveAmount
    } else if (armRightRef.current) {
      armRightRef.current.rotation.z = 0 // Reset when not raised
    }

    if (legLeftRef.current) {
      legLeftRef.current.rotation.x = Math.sin(elapsed * 0.7) * 0.06
    }
    if (legRightRef.current) {
      legRightRef.current.rotation.x = -Math.sin(elapsed * 0.7) * 0.06
    }

    // EYE BLINKING (3-4 second cycle)
    if (eyeGroupRef.current) {
      const blinkCycle = (elapsed * 0.25) % 1 // ~4 second cycle
      // Create blink effect: eyes closed 0.15s every 3.5s
      const normalizedBlink = Math.sin(blinkCycle * Math.PI)
      const eyelidClosure = Math.pow(normalizedBlink, 4) // Sharp blink shape
      eyeGroupRef.current.scale.y = Math.max(0.1, 1 - eyelidClosure * 0.9)
    }

    if (leftPupilRef.current) {
      leftPupilRef.current.position.x = THREE.MathUtils.lerp(leftPupilRef.current.position.x, -0.08 + gazeX, 0.14)
      leftPupilRef.current.position.y = THREE.MathUtils.lerp(leftPupilRef.current.position.y, 0.04 + gazeY, 0.14)
    }
    if (rightPupilRef.current) {
      rightPupilRef.current.position.x = THREE.MathUtils.lerp(rightPupilRef.current.position.x, 0.08 + gazeX, 0.14)
      rightPupilRef.current.position.y = THREE.MathUtils.lerp(rightPupilRef.current.position.y, 0.04 + gazeY, 0.14)
    }

    if (mouthRef.current) {
      const speakingOpen = 1 + speechSmoothRef.current * 2.6
      mouthRef.current.scale.y = THREE.MathUtils.lerp(mouthRef.current.scale.y, speakingOpen, 0.24)
      mouthRef.current.position.y = -0.12 - speechSmoothRef.current * 0.014
    }
    if (browLeftRef.current && browRightRef.current) {
      const browLift = speechSmoothRef.current * 0.02 + Math.sin(elapsed * 0.7) * 0.004
      browLeftRef.current.position.y = 0.16 + browLift
      browRightRef.current.position.y = 0.16 + browLift
      browLeftRef.current.rotation.z = 0.08
      browRightRef.current.rotation.z = -0.08
    }
  })

  return (
    <group ref={rootRef} position={position}>
      {/* TORSO with animation ref - wraps body and controls breathing/swaying */}
      <group ref={pelvisRef}>
        <group ref={torsoRef}>
          <mesh position={[0, 1.0, 0]} castShadow>
            <capsuleGeometry args={[0.2, 0.42, 10, 14]} />
            <meshPhysicalMaterial color={topColor} roughness={0.7} metalness={0.02} clearcoat={0.05} />
          </mesh>

        {/* NECK - connects head to body */}
        <mesh position={[0, 1.42, 0]} castShadow>
          <cylinderGeometry args={[0.12, 0.12, 0.18, 12]} />
          <meshPhysicalMaterial color={skinTone} roughness={0.58} metalness={0} clearcoat={0.08} />
        </mesh>

        {/* LEFT UPPER ARM - from shoulder to elbow */}
          <group ref={armLeftRef}>
            <mesh position={[-0.26, 1.12, 0]} castShadow>
              <capsuleGeometry args={[0.08, 0.35, 6, 10]} />
              <meshPhysicalMaterial color={topColor} roughness={0.72} metalness={0.01} />
            </mesh>

            {/* LEFT FOREARM - from elbow to hand */}
            <mesh position={[-0.42, 0.75, 0]} castShadow>
              <capsuleGeometry args={[0.07, 0.32, 6, 10]} />
              <meshPhysicalMaterial color={skinTone} roughness={0.6} metalness={0} clearcoat={0.07} />
            </mesh>

            {/* LEFT HAND */}
            <group position={[-0.5, 0.3, 0]}>
              <mesh castShadow>
                <boxGeometry args={[0.1, 0.14, 0.12]} />
                <meshPhysicalMaterial color={skinTone} roughness={0.62} metalness={0} clearcoat={0.08} />
              </mesh>
              {/* Fingers - simplified lines */}
              <mesh position={[-0.02, 0.09, 0]} castShadow>
                <cylinderGeometry args={[0.02, 0.02, 0.08, 4]} />
                <meshStandardMaterial color={skinTone} />
              </mesh>
            </group>
          </group>

        {/* RIGHT UPPER ARM with animation ref for gestures */}
        <group ref={armRightRef}>
          <mesh position={[0.26, 1.12, 0]} castShadow>
            <capsuleGeometry args={[0.08, 0.35, 6, 10]} />
            <meshPhysicalMaterial color={topColor} roughness={0.72} metalness={0.01} />
          </mesh>

          {/* RIGHT FOREARM */}
          <mesh position={[0.42, 0.75, 0]} castShadow>
            <capsuleGeometry args={[0.07, 0.32, 6, 10]} />
            <meshPhysicalMaterial color={skinTone} roughness={0.6} metalness={0} clearcoat={0.07} />
          </mesh>

          {/* RIGHT HAND */}
          <group position={[0.5, 0.3, 0]}>
            <mesh castShadow>
              <boxGeometry args={[0.1, 0.14, 0.12]} />
              <meshPhysicalMaterial color={skinTone} roughness={0.62} metalness={0} clearcoat={0.08} />
            </mesh>
            {/* Fingers */}
            <mesh position={[0.02, 0.09, 0]} castShadow>
              <cylinderGeometry args={[0.02, 0.02, 0.08, 4]} />
              <meshStandardMaterial color={skinTone} />
            </mesh>
          </group>
        </group>

        {/* LEFT LEG - thigh */}
          <group ref={legLeftRef}>
            {/* LEFT LEG - thigh */}
            <mesh position={[-0.16, 0.4, 0]} castShadow>
              <capsuleGeometry args={[0.09, 0.5, 6, 10]} />
              <meshPhysicalMaterial color={pantsColor} roughness={0.76} metalness={0.01} />
            </mesh>

            {/* LEFT LEG - calf */}
            <mesh position={[-0.16, -0.15, 0]} castShadow>
              <capsuleGeometry args={[0.08, 0.45, 6, 10]} />
              <meshPhysicalMaterial color={pantsColor} roughness={0.78} metalness={0.01} />
            </mesh>
            <mesh position={[-0.16, -0.55, 0.08]} castShadow>
              <boxGeometry args={[0.18, 0.1, 0.28]} />
              <meshStandardMaterial color={shoeColor} roughness={0.85} metalness={0.02} />
            </mesh>
          </group>

          <group ref={legRightRef}>
            {/* RIGHT LEG - thigh */}
            <mesh position={[0.16, 0.4, 0]} castShadow>
              <capsuleGeometry args={[0.09, 0.5, 6, 10]} />
              <meshPhysicalMaterial color={pantsColor} roughness={0.76} metalness={0.01} />
            </mesh>

            {/* RIGHT LEG - calf */}
            <mesh position={[0.16, -0.15, 0]} castShadow>
              <capsuleGeometry args={[0.08, 0.45, 6, 10]} />
              <meshPhysicalMaterial color={pantsColor} roughness={0.78} metalness={0.01} />
            </mesh>
            <mesh position={[0.16, -0.55, 0.08]} castShadow>
              <boxGeometry args={[0.18, 0.1, 0.28]} />
              <meshStandardMaterial color={shoeColor} roughness={0.85} metalness={0.02} />
            </mesh>
          </group>
        </group>
      </group>

      {/* DETAILED HEAD GROUP with animation ref */}
      <group ref={headRef} position={[0, 1.65, 0.02]}>
        {/* Main head sphere */}
        <mesh castShadow scale={[1, 1.08, 0.95]}>
          <sphereGeometry args={[0.21, 28, 28]} />
          <meshPhysicalMaterial color={skinTone} roughness={0.57} metalness={0} clearcoat={0.1} />
        </mesh>

        {/* Jaw/chin volume to reduce toy-like spherical head */}
        <mesh position={[0, -0.1, 0.11]} castShadow scale={[0.82, 0.58, 0.72]}>
          <sphereGeometry args={[0.15, 20, 20]} />
          <meshPhysicalMaterial color={skinTone} roughness={0.6} metalness={0} clearcoat={0.08} />
        </mesh>

        {/* Hair cap */}
        <mesh position={[0, 0.09, -0.01]} castShadow>
          <sphereGeometry args={[0.205, 24, 20, 0, Math.PI * 2, 0, Math.PI * 0.56]} />
          <meshPhysicalMaterial color={hairColor} roughness={0.92} metalness={0.03} clearcoat={0.06} />
        </mesh>

        {/* EYES GROUP - for blinking animation */}
        <group ref={eyeGroupRef}>
          {/* LEFT EYE WHITE */}
          <mesh position={[-0.08, 0.06, 0.18]}>
            <sphereGeometry args={[0.06, 16, 16]} />
            <meshPhysicalMaterial color={eyeColor} roughness={0.06} metalness={0} transmission={0.02} />
          </mesh>

          {/* LEFT IRIS */}
          <mesh position={[-0.08, 0.04, 0.21]}>
            <sphereGeometry args={[0.035, 12, 12]} />
            <meshPhysicalMaterial color={irisColor} roughness={0.2} metalness={0.1} clearcoat={0.12} />
          </mesh>

          {/* LEFT PUPIL */}
          <mesh ref={leftPupilRef} position={[-0.08, 0.04, 0.225]}>
            <sphereGeometry args={[0.015, 8, 8]} />
            <meshStandardMaterial color="#000000" emissive="#000000" />
          </mesh>

          {/* LEFT EYELID - upper (skin tone half-sphere) */}
          <mesh position={[-0.08, 0.12, 0.18]}>
            <sphereGeometry args={[0.065, 16, 8]} />
            <meshStandardMaterial color={skinTone} roughness={0.6} />
          </mesh>

          {/* RIGHT EYE WHITE */}
          <mesh position={[0.08, 0.06, 0.18]}>
            <sphereGeometry args={[0.06, 16, 16]} />
            <meshPhysicalMaterial color={eyeColor} roughness={0.06} metalness={0} transmission={0.02} />
          </mesh>

          {/* RIGHT IRIS */}
          <mesh position={[0.08, 0.04, 0.21]}>
            <sphereGeometry args={[0.035, 12, 12]} />
            <meshPhysicalMaterial color={irisColor} roughness={0.2} metalness={0.1} clearcoat={0.12} />
          </mesh>

          {/* RIGHT PUPIL */}
          <mesh ref={rightPupilRef} position={[0.08, 0.04, 0.225]}>
            <sphereGeometry args={[0.015, 8, 8]} />
            <meshStandardMaterial color="#000000" emissive="#000000" />
          </mesh>

          {/* RIGHT EYELID - upper */}
          <mesh position={[0.08, 0.12, 0.18]}>
            <sphereGeometry args={[0.065, 16, 8]} />
            <meshStandardMaterial color={skinTone} roughness={0.6} />
          </mesh>
        </group>

        {/* NOSE - simple triangle pointing forward */}
        <mesh position={[0, -0.02, 0.19]} castShadow>
          <coneGeometry args={[0.04, 0.06, 8]} />
          <meshPhysicalMaterial color={skinTone} roughness={0.62} metalness={0} clearcoat={0.06} />
        </mesh>

        {/* Eyebrows */}
        <mesh ref={browLeftRef} position={[-0.08, 0.16, 0.2]}>
          <boxGeometry args={[0.07, 0.015, 0.015]} />
          <meshStandardMaterial color={hairColor} roughness={0.9} />
        </mesh>
        <mesh ref={browRightRef} position={[0.08, 0.16, 0.2]}>
          <boxGeometry args={[0.07, 0.015, 0.015]} />
          <meshStandardMaterial color={hairColor} roughness={0.9} />
        </mesh>

        {/* MOUTH - subtle line */}
        <mesh ref={mouthRef} position={[0, -0.12, 0.18]}>
          <boxGeometry args={[0.12, 0.02, 0.02]} />
          <meshPhysicalMaterial color="#b76b5d" roughness={0.63} metalness={0} clearcoat={0.05} />
        </mesh>

        {/* LEFT EAR */}
        <mesh position={[-0.23, 0, 0]} castShadow>
          <sphereGeometry args={[0.05, 12, 12]} />
          <meshPhysicalMaterial color={skinTone} roughness={0.62} metalness={0} clearcoat={0.06} />
        </mesh>

        {/* RIGHT EAR */}
        <mesh position={[0.23, 0, 0]} castShadow>
          <sphereGeometry args={[0.05, 12, 12]} />
          <meshPhysicalMaterial color={skinTone} roughness={0.62} metalness={0} clearcoat={0.06} />
        </mesh>

        {/* FACE TEXTURE OVERLAY - camera feed mapped spherically */}
        <mesh position={[0, 0, 0.215]}>
          <icosahedronGeometry args={[0.18, 4]} />
          {faceTexture ? (
            <meshBasicMaterial map={faceTexture} toneMapped={false} transparent opacity={0.84} />
          ) : (
            <meshPhysicalMaterial color={skinTone} roughness={0.5} metalness={0} clearcoat={0.06} />
          )}
        </mesh>
      </group>

      {/* NAME TAG - below avatar */}
      <Text
        position={[0, -0.25, 0]}
        fontSize={0.06}
        color="#1f2937"
        anchorX="center"
        anchorY="middle"
        maxWidth={0.9}
      >
        {name.slice(0, 18)}{isLocal ? " (You)" : ""}
      </Text>

      {/* TEACHER LABEL */}
      {isTeacher && (
        <Text position={[0, 2.05, 0]} fontSize={0.055} color="#1e40af" anchorX="center" anchorY="middle" fontWeight="bold">
          👨‍🏫 Instructor
        </Text>
      )}

      {/* HAND RAISED INDICATOR */}
      {isHandRaised && (
        <group position={[0.4, 1.85, 0]}>
          <mesh>
            <sphereGeometry args={[0.12, 12, 12]} />
            <meshStandardMaterial color="#fbbf24" roughness={0.4} />
          </mesh>
          <Text position={[0, 0, 0.13]} fontSize={0.12} color="#ffffff" anchorX="center" anchorY="middle">
            ✋
          </Text>
        </group>
      )}

      {/* MUTED INDICATOR */}
      {isMuted && (
        <group position={[-0.4, 1.85, 0]}>
          <mesh>
            <sphereGeometry args={[0.12, 12, 12]} />
            <meshStandardMaterial color="#ef4444" roughness={0.4} />
          </mesh>
          <Text position={[0, 0, 0.13]} fontSize={0.11} color="#ffffff" anchorX="center" anchorY="middle">
            🔇
          </Text>
        </group>
      )}
    </group>
  )
}

// Utility function to hash a string into a number between 0 and 1
function hashString(str: string): number {
  let hash = 0
  for (let i = 0; i < str.length; i++) {
    hash = (hash << 5) - hash + str.charCodeAt(i)
    hash = hash & hash // Convert to 32-bit integer
  }
  return Math.abs(hash % 1000) / 1000 // Return 0-1
}

// Utility function to generate consistent outfit colors based on participant identity
function getOutfitColor(identity: string): string {
  const colors = [
    "#2563eb", // blue
    "#059669", // emerald
    "#dc2626", // red
    "#ea580c", // orange
    "#7c3aed", // purple
    "#0891b2", // cyan
    "#65a30d", // lime
    "#d97706", // amber
    "#0369a1", // sky
    "#be185d", // pink
  ]
  // Generate consistent hash from identity string
  let hash = 0
  for (let i = 0; i < identity.length; i++) {
    hash = (hash << 5) - hash + identity.charCodeAt(i)
    hash = hash & hash // Convert to 32-bit integer
  }
  return colors[Math.abs(hash) % colors.length]
}

function getSkinTone(identity: string): string {
  const tones = ["#f6d6bd", "#e7bf98", "#c9956f", "#9f6f4a", "#6e462f"]
  let hash = 0
  for (let i = 0; i < identity.length; i++) {
    hash = (hash << 5) - hash + identity.charCodeAt(i)
    hash = hash & hash
  }
  return tones[Math.abs(hash) % tones.length]
}

function getHairColor(identity: string): string {
  const tones = ["#1f2937", "#111827", "#422006", "#92400e", "#334155"]
  let hash = 7
  for (let i = 0; i < identity.length; i++) {
    hash = (hash << 5) - hash + identity.charCodeAt(i)
    hash = hash & hash
  }
  return tones[Math.abs(hash) % tones.length]
}

function getIrisColor(identity: string): string {
  const tones = ["#2f3b4a", "#4a3a2f", "#3e5a3b", "#1f2937"]
  let hash = 11
  for (let i = 0; i < identity.length; i++) {
    hash = (hash << 5) - hash + identity.charCodeAt(i)
    hash = hash & hash
  }
  return tones[Math.abs(hash) % tones.length]
}

function adjustColor(hex: string, lightnessDelta: number, saturationDelta = 0): string {
  const c = new THREE.Color(hex)
  const hsl = { h: 0, s: 0, l: 0 }
  c.getHSL(hsl)
  c.setHSL(hsl.h, clamp01(hsl.s + saturationDelta), clamp01(hsl.l + lightnessDelta))
  return `#${c.getHexString()}`
}

function ClassroomDesk({ position, rotation }: { position: Vec3; rotation?: number }) {
  const rotationY = rotation ?? 0

  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      {/* Desk surface */}
      <mesh position={[0, 0.75, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.05, 0.06, 0.68]} />
        <meshStandardMaterial color="#8b6f47" roughness={0.65} />
      </mesh>

      {/* Desk legs - 4 legs */}
      {[[-0.4, -0.25], [0.4, -0.25], [-0.4, 0.25], [0.4, 0.25]].map(([x, z], i) => (
        <mesh key={i} position={[x, 0.39, z]} castShadow receiveShadow>
          <boxGeometry args={[0.08, 0.78, 0.08]} />
          <meshStandardMaterial color="#5b381a" roughness={0.8} />
        </mesh>
      ))}

      {/* Monitor stand base */}
      <mesh position={[0, 0.6, -0.25]} castShadow receiveShadow>
        <boxGeometry args={[0.45, 0.08, 0.15]} />
        <meshStandardMaterial color="#2a2a2a" roughness={0.7} />
      </mesh>

      {/* Monitor screen */}
      <mesh position={[0, 0.88, -0.28]} castShadow receiveShadow>
        <boxGeometry args={[0.5, 0.35, 0.04]} />
        <meshStandardMaterial color="#1a1a1a" roughness={0.4} metalness={0.2} />
      </mesh>

      {/* Monitor screen display area - dark gray/blue */}
      <mesh position={[0, 0.88, -0.25]}>
        <planeGeometry args={[0.46, 0.32]} />
        <meshStandardMaterial color="#0a1628" roughness={0.8} emissive="#0a1628" emissiveIntensity={0.3} />
      </mesh>

      {/* Keyboard - simple box */}
      <mesh position={[0, 0.57, 0.15]} castShadow receiveShadow>
        <boxGeometry args={[0.4, 0.04, 0.2]} />
        <meshStandardMaterial color="#222222" roughness={0.8} />
      </mesh>

      {/* Mouse - small sphere on side */}
      <mesh position={[0.28, 0.61, 0.18]} castShadow>
        <sphereGeometry args={[0.04, 8, 8]} />
        <meshStandardMaterial color="#333333" roughness={0.7} />
      </mesh>

      {/* Desk drawer front */}
      <mesh position={[0, 0.2, -0.3]} castShadow receiveShadow>
        <boxGeometry args={[0.6, 0.25, 0.08]} />
        <meshStandardMaterial color="#5b381a" roughness={0.8} />
      </mesh>
    </group>
  )
}

function TeacherPodium({ position }: { position: Vec3 }) {
  return (
    <group position={position}>
      {/* Main podium base */}
      <mesh castShadow receiveShadow>
        <boxGeometry args={[1.45, 0.85, 0.8]} />
        <meshStandardMaterial color="#705d47" roughness={0.65} metalness={0.05} />
      </mesh>

      {/* Top surface of podium */}
      <mesh position={[0, 0.36, 0.33]} castShadow receiveShadow>
        <boxGeometry args={[1.35, 0.12, 0.1]} />
        <meshStandardMaterial color="#5a4a3a" roughness={0.6} />
      </mesh>

      {/* Front panel - darker */}
      <mesh position={[0, 0, -0.42]} castShadow receiveShadow>
        <boxGeometry args={[1.45, 0.85, 0.05]} />
        <meshStandardMaterial color="#3f3f3f" roughness={0.8} />
      </mesh>

      {/* Teacher's monitor on podium - larger than student monitors */}
      <mesh position={[0, 0.6, 0.2]} castShadow receiveShadow>
        <boxGeometry args={[0.7, 0.45, 0.08]} />
        <meshStandardMaterial color="#1a1a1a" roughness={0.4} metalness={0.2} />
      </mesh>

      {/* Monitor display area */}
      <mesh position={[0, 0.6, 0.25]}>
        <planeGeometry args={[0.65, 0.4]} />
        <meshStandardMaterial color="#001a33" roughness={0.8} emissive="#001a33" emissiveIntensity={0.3} />
      </mesh>

      {/* Teacher's keyboard */}
      <mesh position={[0, 0.38, 0.35]} castShadow receiveShadow>
        <boxGeometry args={[0.6, 0.05, 0.25]} />
        <meshStandardMaterial color="#1a1a1a" roughness={0.8} />
      </mesh>
    </group>
  )
}

function Whiteboard({
  position,
  boardTexture,
}: {
  position: Vec3
  boardTexture: THREE.Texture
}) {
  return (
    <group position={position}>
      <mesh position={[0, 1.5, 0]} castShadow receiveShadow>
        <boxGeometry args={[3.6, 2.1, 0.1]} />
        <meshStandardMaterial color="#2d2d2d" />
      </mesh>
      <mesh position={[0, 1.5, 0.06]} receiveShadow>
        <planeGeometry args={[3.45, 1.95]} />
        <meshBasicMaterial map={boardTexture} toneMapped={false} />
      </mesh>
    </group>
  )
}

function WallProjector({ position, rotationY, texture }: { position: Vec3; rotationY: number; texture: THREE.VideoTexture | null }) {
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <mesh position={[0, 0, 0]} castShadow>
        <boxGeometry args={[3.2, 2, 0.1]} />
        <meshStandardMaterial color="#1f2937" />
      </mesh>
      <mesh position={[0, 0, 0.06]}>
        <planeGeometry args={[3.04, 1.84]} />
        {texture ? (
          <meshBasicMaterial map={texture} toneMapped={false} />
        ) : (
          <meshStandardMaterial color="#0f172a" emissive="#0f172a" emissiveIntensity={0.4} />
        )}
      </mesh>
    </group>
  )
}

function Floor() {
  const texture = useMemo(() => {
    const canvas = document.createElement("canvas")
    canvas.width = 512
    canvas.height = 512
    const ctx = canvas.getContext("2d")!
    ctx.fillStyle = "#ceb182"
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.strokeStyle = "#a58257"
    ctx.lineWidth = 7
    const cell = 64
    for (let i = 0; i < canvas.width; i += cell) {
      for (let j = 0; j < canvas.height; j += cell) {
        ctx.strokeRect(i + 4, j + 4, cell - 8, cell - 8)
      }
    }

    // Subtle grain for less flat floor response under lighting.
    for (let i = 0; i < 2600; i++) {
      const x = (i * 97) % canvas.width
      const y = (i * 57) % canvas.height
      const alpha = ((i % 7) + 1) * 0.008
      ctx.fillStyle = `rgba(80,55,30,${alpha.toFixed(3)})`
      ctx.fillRect(x, y, 2, 2)
    }
    const tex = new THREE.CanvasTexture(canvas)
    tex.wrapS = THREE.RepeatWrapping
    tex.wrapT = THREE.RepeatWrapping
    tex.repeat.set(1, 1)
    tex.needsUpdate = true
    return tex
  }, [])

  useEffect(() => () => texture.dispose(), [texture])

  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
      <planeGeometry args={[14, 11]} />
      <meshPhysicalMaterial color="#ceb182" roughness={0.88} metalness={0.01} clearcoat={0.02} map={texture} />
    </mesh>
  )
}

function VRScene() {
  const participants = useParticipants()
  const { localParticipant } = useLocalParticipant()
  const room = useRoomContext()
  const {
    participants: storeParticipants,
    roomName,
    localIdentity,
    isHost: localIsHost,
    whiteboardText,
    whiteboardStrokes,
    addWhiteboardStroke,
  } = useMeetStore()

  const allParticipants = [
    localParticipant,
    ...participants.filter((p) => p.identity !== localParticipant.identity),
  ]

  const teacherParticipant =
    allParticipants.find((p) => storeParticipants.get(p.identity)?.isHost) ||
    (localIsHost ? localParticipant : allParticipants[0] || null)

  const studentParticipants = allParticipants.filter((p) => p.identity !== teacherParticipant?.identity)

  const studentDeskPositions = useMemo(() => {
    const ids = studentParticipants.map((p) => p.identity)
    return buildStudentDeskLayout(ids)
  }, [studentParticipants.map((p) => p.identity).join("|")])

  const screenTracks = useTracks([{ source: Track.Source.ScreenShare, withPlaceholder: false }], {
    onlySubscribed: false,
  })
  const [projectionTexture, setProjectionTexture] = useState<THREE.VideoTexture | null>(null)
  const [sharedRiggedAvatarUrl, setSharedRiggedAvatarUrl] = useState<string | null>(null)
  const whiteboardCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const whiteboardTexture = useMemo(() => {
    const canvas = document.createElement("canvas")
    canvas.width = WHITEBOARD_CANVAS_WIDTH
    canvas.height = WHITEBOARD_CANVAS_HEIGHT
    whiteboardCanvasRef.current = canvas

    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.SRGBColorSpace
    texture.generateMipmaps = false
    texture.needsUpdate = true
    return texture
  }, [])

  useEffect(() => {
    if (!whiteboardCanvasRef.current) return
    drawWhiteboardSurface(whiteboardCanvasRef.current, whiteboardText, whiteboardStrokes)
    whiteboardTexture.needsUpdate = true
  }, [whiteboardText, whiteboardStrokes, whiteboardTexture])

  useEffect(() => {
    return () => {
      whiteboardTexture.dispose()
    }
  }, [whiteboardTexture])

  useEffect(() => {
    const active = screenTracks.find((t) => t.publication?.isSubscribed && t.publication?.track?.mediaStreamTrack)
    if (!active) {
      setProjectionTexture(null)
      return
    }

    const track = active.publication!.track!
    const video = document.createElement("video")
    video.muted = true
    video.playsInline = true
    video.autoplay = true
    video.srcObject = new MediaStream([track.mediaStreamTrack!])
    void video.play().catch(() => {})

    const tex = new THREE.VideoTexture(video)
    tex.colorSpace = THREE.SRGBColorSpace
    tex.generateMipmaps = false
    setProjectionTexture(tex)

    return () => {
      video.pause()
      video.srcObject = null
      tex.dispose()
      setProjectionTexture(null)
    }
  }, [screenTracks.map((t) => t.publication?.trackSid).join(",")])

  useEffect(() => {
    let cancelled = false
    const configured = process.env.NEXT_PUBLIC_VR_AVATAR_URL
    const candidates = [configured, "/avatars/humanoid.glb", "/avatars/avatar.glb", "/avatars/default.glb"].filter(
      Boolean,
    ) as string[]

    const detectRiggedAvatar = async () => {
      for (const avatarUrl of candidates) {
        try {
          const res = await fetch(avatarUrl, { method: "HEAD" })
          if (!cancelled && res.ok) {
            setSharedRiggedAvatarUrl(avatarUrl)
            useGLTF.preload(avatarUrl)
            return
          }
        } catch {
          // Try next candidate.
        }
      }

      if (!cancelled) {
        setSharedRiggedAvatarUrl(null)
      }
    }

    detectRiggedAvatar()
    return () => {
      cancelled = true
    }
  }, [])

  const isInSceneDrawingRef = useRef(false)
  const inSceneStrokeRef = useRef<WhiteboardPoint[]>([])

  const pushBoardStroke = useCallback(
    async (stroke: WhiteboardStroke) => {
      const payload = new TextEncoder().encode(
        JSON.stringify({
          type: "board_stroke",
          stroke,
        }),
      )
      await room.localParticipant.publishData(payload, { reliable: true })
    },
    [room],
  )

  const appendInScenePoint = useCallback((evt: ThreeEvent<PointerEvent>) => {
    const uv = evt.uv
    if (!uv) return
    const point: WhiteboardPoint = {
      x: clamp01(uv.x),
      y: clamp01(1 - uv.y),
    }

    const active = inSceneStrokeRef.current
    const prev = active[active.length - 1]
    if (!prev) {
      active.push(point)
      return
    }

    const dx = point.x - prev.x
    const dy = point.y - prev.y
    const distance = Math.sqrt(dx * dx + dy * dy)
    if (distance >= 0.0035) {
      active.push(point)
    }
  }, [])

  const finalizeInSceneStroke = useCallback(async () => {
    const points = inSceneStrokeRef.current
    if (points.length < 2) {
      inSceneStrokeRef.current = []
      return
    }

    const stroke: WhiteboardStroke = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      color: "#0f172a",
      width: 4,
      points: [...points],
    }

    addWhiteboardStroke(stroke)
    inSceneStrokeRef.current = []
    await pushBoardStroke(stroke)
  }, [addWhiteboardStroke, pushBoardStroke])

  return (
    <>
      <PerspectiveCamera makeDefault position={[0, 1.6, 5.5]} fov={72} />
      <OrbitControls enableZoom enablePan={false} minDistance={2.5} maxDistance={12} target={[0, 1.4, -2.2]} />

      <fog attach="fog" args={["#c9d2dc", 9, 28]} />

      {/* IMPROVED LIGHTING SETUP */}
      <ambientLight intensity={0.32} color="#c0c8ff" />
      <hemisphereLight intensity={0.42} color="#f7fbff" groundColor="#b08f64" />

      {/* Ceiling fluorescent-style lights */}
      <pointLight position={[-3, 3.6, -2]} intensity={0.48} color="#e9f0ff" castShadow />
      <pointLight position={[3, 3.6, -2]} intensity={0.48} color="#e9f0ff" castShadow />
      <pointLight position={[-3, 3.6, 2]} intensity={0.44} color="#e9f0ff" castShadow />
      <pointLight position={[3, 3.6, 2]} intensity={0.44} color="#e9f0ff" castShadow />

      {/* Sun from rear windows */}
      <directionalLight position={[-5, 5.5, -7]} intensity={0.78} color="#ffe6c7" castShadow shadow-mapSize-width={2048} shadow-mapSize-height={2048} />

      {/* Gentle rim light for depth */}
      <pointLight position={[0, 2.5, 6]} intensity={0.23} color="#f2ede2" />

      <Floor />

      <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 3.8, 0]} receiveShadow>
        <planeGeometry args={[14, 11]} />
        <meshPhysicalMaterial color="#f4f2ee" roughness={0.93} metalness={0} />
      </mesh>

      <mesh position={[0, 1.9, -5.5]} receiveShadow>
        <planeGeometry args={[14, 3.8]} />
        <meshPhysicalMaterial color="#eadfce" roughness={0.88} metalness={0} />
      </mesh>
      <mesh position={[0, 1.9, 5.5]} receiveShadow>
        <planeGeometry args={[14, 3.8]} />
        <meshPhysicalMaterial color="#d4c8b5" roughness={0.9} metalness={0} />
      </mesh>
      <mesh rotation={[0, Math.PI / 2, 0]} position={[-7, 1.9, 0]} receiveShadow>
        <planeGeometry args={[11, 3.8]} />
        <meshPhysicalMaterial color="#d8ccba" roughness={0.9} metalness={0} />
      </mesh>
      <mesh rotation={[0, Math.PI / 2, 0]} position={[7, 1.9, 0]} receiveShadow>
        <planeGeometry args={[11, 3.8]} />
        <meshPhysicalMaterial color="#d8ccba" roughness={0.9} metalness={0} />
      </mesh>

      {/* WINDOWS on back wall - 3 windows */}
      {[-3.5, 0, 3.5].map((x) => (
        <group key={`window-${x}`} position={[x, 2.2, -6.95]}>
          {/* Window frame */}
          <mesh position={[0, 0, 0]} castShadow receiveShadow>
            <boxGeometry args={[1.6, 1.4, 0.08]} />
            <meshStandardMaterial color="#2d3748" roughness={0.8} />
          </mesh>
          {/* Glass pane - semi-transparent blue tint */}
          <mesh position={[0, 0, 0.06]}>
            <planeGeometry args={[1.5, 1.3]} />
            <meshStandardMaterial color="#a8d8ff" transparent opacity={0.3} roughness={0.3} metalness={0.1} />
          </mesh>
          {/* Window sill */}
          <mesh position={[0, -0.75, 0]} castShadow receiveShadow>
            <boxGeometry args={[1.7, 0.1, 0.15]} />
            <meshStandardMaterial color="#5a4f47" roughness={0.75} />
          </mesh>
        </group>
      ))}

      {/* DOOR on side wall */}
      <group position={[-6.95, 1.55, 1.8]}>
        {/* Door frame */}
        <mesh castShadow receiveShadow>
          <boxGeometry args={[0.9, 2.2, 0.08]} />
          <meshStandardMaterial color="#3f3f3f" roughness={0.85} />
        </mesh>
        {/* Door panel - wood color */}
        <mesh position={[0, 0, 0.06]} castShadow receiveShadow>
          <boxGeometry args={[0.8, 2.1, 0.04]} />
          <meshStandardMaterial color="#6b4423" roughness={0.65} metalness={0.05} />
        </mesh>
        {/* Door handle */}
        <mesh position={[0.3, 0, 0.1]} castShadow>
          <sphereGeometry args={[0.05, 8, 8]} />
          <meshStandardMaterial color="#c0a080" roughness={0.4} metalness={0.6} />
        </mesh>
      </group>

      {/* CLOCK on wall */}
      <group position={[0, 3.2, -6.95]}>
        {/* Clock frame */}
        <mesh castShadow>
          <cylinderGeometry args={[0.35, 0.35, 0.08, 32]} />
          <meshStandardMaterial color="#8b7355" roughness={0.7} />
        </mesh>
        {/* Clock face */}
        <mesh position={[0, 0.05, 0.06]}>
          <cylinderGeometry args={[0.32, 0.32, 0.02, 32]} />
          <meshStandardMaterial color="#f5f5f0" />
        </mesh>
        {/* Hour markers - text would be expensive, skip for performance */}
      </group>

      {/* BULLETIN BOARD on left wall */}
      <group position={[-6.95, 2.2, -3]}>
        {/* Board frame */}
        <mesh castShadow receiveShadow>
          <boxGeometry args={[2.0, 1.6, 0.1]} />
          <meshStandardMaterial color="#5a4a3a" roughness={0.8} />
        </mesh>
        {/* Cork board surface */}
        <mesh position={[0, 0, 0.08]} receiveShadow>
          <planeGeometry args={[1.9, 1.5]} />
          <meshStandardMaterial color="#d4a574" roughness={0.85} />
        </mesh>
      </group>

      {/* Ceiling light fixtures (hanging) - 4 fixtures */}
      {[-3, 3].map((x) => [
        <group key={`light-fixture-${x}-back`} position={[x, 3.5, -2]}>
          {/* Fixture body */}
          <mesh castShadow>
            <boxGeometry args={[0.3, 0.15, 0.3]} />
            <meshStandardMaterial color="#4a4a4a" roughness={0.6} />
          </mesh>
          {/* Light diffuser */}
          <mesh position={[0, -0.12, 0]}>
            <planeGeometry args={[0.28, 0.28]} />
            <meshStandardMaterial color="#f0f0f0" emissive="#c0c0ff" emissiveIntensity={0.2} />
          </mesh>
        </group>,
        <group key={`light-fixture-${x}-front`} position={[x, 3.5, 2]}>
          {/* Fixture body */}
          <mesh castShadow>
            <boxGeometry args={[0.3, 0.15, 0.3]} />
            <meshStandardMaterial color="#4a4a4a" roughness={0.6} />
          </mesh>
          {/* Light diffuser */}
          <mesh position={[0, -0.12, 0]}>
            <planeGeometry args={[0.28, 0.28]} />
            <meshStandardMaterial color="#f0f0f0" emissive="#c0c0ff" emissiveIntensity={0.2} />
          </mesh>
        </group>,
      ])}

      <Whiteboard position={[0, 1.8, -5.45]} boardTexture={whiteboardTexture} />
      {localIsHost && (
        <>
          <mesh
            position={[0, 3.3, -5.37]}
            onPointerDown={(evt) => {
              evt.stopPropagation()
              isInSceneDrawingRef.current = true
              inSceneStrokeRef.current = []
              appendInScenePoint(evt)
            }}
            onPointerMove={(evt) => {
              if (!isInSceneDrawingRef.current) return
              evt.stopPropagation()
              appendInScenePoint(evt)
            }}
            onPointerUp={(evt) => {
              if (!isInSceneDrawingRef.current) return
              evt.stopPropagation()
              isInSceneDrawingRef.current = false
              void finalizeInSceneStroke()
            }}
            onPointerLeave={() => {
              if (!isInSceneDrawingRef.current) return
              isInSceneDrawingRef.current = false
              void finalizeInSceneStroke()
            }}
          >
            <planeGeometry args={[3.45, 1.95]} />
            <meshBasicMaterial transparent opacity={0.02} depthWrite={false} />
          </mesh>
          <Text position={[0, 2.08, -5.32]} fontSize={0.08} color="#334155" anchorX="center" anchorY="middle">
            Host can draw on board directly in 3D
          </Text>
        </>
      )}
      <WallProjector position={[6.92, 2.1, -0.8]} rotationY={-Math.PI / 2} texture={projectionTexture} />

      <group position={[0, 3.0, -5.44]}>
        <mesh castShadow receiveShadow>
          <boxGeometry args={[2.65, 1.5, 0.08]} />
          <meshStandardMaterial color="#1f2937" />
        </mesh>
        <mesh position={[0, 0, 0.05]}>
          <planeGeometry args={[2.45, 1.3]} />
          {projectionTexture ? (
            <meshBasicMaterial map={projectionTexture} toneMapped={false} />
          ) : (
            <meshStandardMaterial color="#0f172a" emissive="#0f172a" emissiveIntensity={0.45} />
          )}
        </mesh>
      </group>

      {studentDeskPositions.map((deskData, i) => (
        <ClassroomDesk key={i} position={deskData.pos} rotation={deskData.rotation} />
      ))}

      <TeacherPodium position={[0, 0.41, -4.25]} />

      {teacherParticipant && (
        <RiggedOrProceduralCharacter
          key={teacherParticipant.identity}
          participant={teacherParticipant}
          position={[0, 0.78, -3.65]}
          isTeacher
          isLocal={teacherParticipant.identity === localIdentity}
          riggedAvatarUrl={sharedRiggedAvatarUrl}
        />
      )}

      {studentParticipants.map((p, i) => {
        const deskData = studentDeskPositions[i] || { pos: [0, 0.75, -1.2], rotation: 0 }
        return (
          <RiggedOrProceduralCharacter
            key={p.identity}
            participant={p}
            position={[deskData.pos[0], 0.78, deskData.pos[2] + 0.08]}
            isTeacher={false}
            isLocal={p.identity === localIdentity}
            riggedAvatarUrl={sharedRiggedAvatarUrl}
          />
        )
      })}

      <Text
        position={[0, 3.45, -5.3]}
        fontSize={0.21}
        color="#1f2937"
        anchorX="center"
        anchorY="middle"
      >
        {roomName || "Classroom"}
      </Text>
    </>
  )
}

function VRControlBar() {
  const room = useRoomContext()
  const {
    isMicOn,
    isCamOn,
    isHandRaised,
    isHost,
    whiteboardText,
    whiteboardStrokes,
    toggleMic,
    toggleCam,
    toggleHandRaise,
    toggleVRMode,
    setWhiteboardText,
    addWhiteboardStroke,
    removeLastWhiteboardStroke,
    clearWhiteboardStrokes,
  } = useMeetStore()
  const { localParticipant } = useLocalParticipant()

  const [boardOpen, setBoardOpen] = useState(false)
  const [draft, setDraft] = useState(whiteboardText)
  const [xrSupported, setXrSupported] = useState<boolean | null>(null)
  const [xrStatusText, setXrStatusText] = useState("")
  const [isEnteringVR, setIsEnteringVR] = useState(false)
  const [isDrawing, setIsDrawing] = useState(false)
  const [activeStroke, setActiveStroke] = useState<WhiteboardPoint[]>([])
  const boardCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const [strokeColor, setStrokeColor] = useState("#0f172a")
  const [strokeWidth, setStrokeWidth] = useState(4)
  const [isEraser, setIsEraser] = useState(false)

  useEffect(() => {
    setDraft(whiteboardText)
  }, [whiteboardText])

  useEffect(() => {
    let cancelled = false

    const detectXR = async () => {
      if (typeof navigator === "undefined" || !("xr" in navigator) || !(navigator as any).xr) {
        if (!cancelled) {
          setXrSupported(false)
          setXrStatusText("WebXR unavailable in this browser")
        }
        return
      }

      try {
        const supported = await (navigator as any).xr.isSessionSupported("immersive-vr")
        if (!cancelled) {
          setXrSupported(Boolean(supported))
          setXrStatusText(supported ? "" : "VR headset/session not available")
        }
      } catch {
        if (!cancelled) {
          setXrSupported(false)
          setXrStatusText("VR support check failed")
        }
      }
    }

    detectXR()
    return () => {
      cancelled = true
    }
  }, [])

  const pushBoardUpdate = useCallback(
    async (text: string) => {
      setWhiteboardText(text)
      const payload = new TextEncoder().encode(
        JSON.stringify({
          type: "board_update",
          text: text.slice(0, 800),
        }),
      )
      await room.localParticipant.publishData(payload, { reliable: true })
    },
    [room, setWhiteboardText],
  )

  const pushBoardStroke = useCallback(
    async (stroke: WhiteboardStroke) => {
      const payload = new TextEncoder().encode(
        JSON.stringify({
          type: "board_stroke",
          stroke,
        }),
      )
      await room.localParticipant.publishData(payload, { reliable: true })
    },
    [room],
  )

  const broadcastBoardState = useCallback(async () => {
    const payload = new TextEncoder().encode(
      JSON.stringify({
        type: "board_state_sync",
        text: whiteboardText,
        strokes: whiteboardStrokes,
      }),
    )
    await room.localParticipant.publishData(payload, { reliable: true })
  }, [room, whiteboardText, whiteboardStrokes])

  const clearBoard = useCallback(
    async (clearText: boolean) => {
      clearWhiteboardStrokes()
      if (clearText) {
        setDraft("")
        setWhiteboardText("")
      }
      const payload = new TextEncoder().encode(JSON.stringify({ type: "board_clear", clearText }))
      await room.localParticipant.publishData(payload, { reliable: true })
    },
    [room, clearWhiteboardStrokes, setWhiteboardText],
  )

  const undoLastStroke = useCallback(async () => {
    removeLastWhiteboardStroke()
    const payload = new TextEncoder().encode(JSON.stringify({ type: "board_undo" }))
    await room.localParticipant.publishData(payload, { reliable: true })
  }, [room, removeLastWhiteboardStroke])

  const exportBoardAsImage = useCallback(() => {
    if (!boardCanvasRef.current) return
    const a = document.createElement("a")
    a.href = boardCanvasRef.current.toDataURL("image/png")
    a.download = `vr-board-${Date.now()}.png`
    a.click()
  }, [])

  const getPointFromPointer = useCallback((evt: ReactPointerEvent<HTMLCanvasElement>): WhiteboardPoint => {
    const rect = evt.currentTarget.getBoundingClientRect()
    const x = clamp01((evt.clientX - rect.left) / rect.width)
    const y = clamp01((evt.clientY - rect.top) / rect.height)
    return { x, y }
  }, [])

  useEffect(() => {
    if (!boardCanvasRef.current) return
    const draftStroke: WhiteboardStroke[] =
      activeStroke.length >= 2
        ? [
            {
              id: "draft",
              color: strokeColor,
              width: strokeWidth,
              points: activeStroke,
            },
          ]
        : []
    drawWhiteboardSurface(boardCanvasRef.current, draft, [...whiteboardStrokes, ...draftStroke])
  }, [whiteboardStrokes, activeStroke, draft])

  useEffect(() => {
    if (!isHost) return
    broadcastBoardState().catch(() => {})
  }, [isHost, whiteboardText, whiteboardStrokes, broadcastBoardState])

  const handleMic = async () => {
    await localParticipant.setMicrophoneEnabled(!isMicOn)
    toggleMic()
  }

  const handleCam = async () => {
    await localParticipant.setCameraEnabled(!isCamOn)
    toggleCam()
  }

  const handleEnterVR = async () => {
    if (xrSupported !== true || isEnteringVR) return

    try {
      setIsEnteringVR(true)
      setXrStatusText("")
      await xrStore.enterVR()
    } catch {
      setXrStatusText("Could not start VR session")
    } finally {
      setIsEnteringVR(false)
    }
  }

  return (
    <>
      {isHost && boardOpen && (
        <div className="absolute bottom-28 left-1/2 -translate-x-1/2 w-[42rem] max-w-[96vw] bg-black/80 backdrop-blur-md border border-gray-700 rounded-2xl p-4 z-30">
          <div className="text-sm text-white font-semibold mb-2">Teacher Board</div>
          <canvas
            ref={boardCanvasRef}
            width={WHITEBOARD_CANVAS_WIDTH}
            height={WHITEBOARD_CANVAS_HEIGHT}
            className="w-full h-56 rounded-xl bg-slate-50 border border-gray-700 touch-none cursor-crosshair"
            onPointerDown={(evt) => {
              const point = getPointFromPointer(evt)
              setActiveStroke([point])
              setIsDrawing(true)
            }}
            onPointerMove={(evt) => {
              if (!isDrawing) return
              const point = getPointFromPointer(evt)
              setActiveStroke((prev) => [...prev, point])
            }}
            onPointerUp={() => {
              setIsDrawing(false)
              if (activeStroke.length < 2) {
                setActiveStroke([])
                return
              }
              const stroke: WhiteboardStroke = {
                id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
                color: isEraser ? "#f8fafc" : strokeColor,
                width: strokeWidth,
                points: activeStroke,
              }
              addWhiteboardStroke(stroke)
              pushBoardStroke(stroke).catch(() => {})
              setActiveStroke([])
            }}
            onPointerLeave={() => {
              if (!isDrawing) return
              setIsDrawing(false)
              if (activeStroke.length >= 2) {
                const stroke: WhiteboardStroke = {
                  id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
                  color: isEraser ? "#f8fafc" : strokeColor,
                  width: strokeWidth,
                  points: activeStroke,
                }
                addWhiteboardStroke(stroke)
                pushBoardStroke(stroke).catch(() => {})
              }
              setActiveStroke([])
            }}
          />
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value.slice(0, 800))}
            placeholder="Write notes, equations, instructions..."
            className="w-full h-28 mt-3 resize-none rounded-xl bg-gray-900/90 border border-gray-700 text-gray-100 text-sm p-3 outline-none focus:border-blue-500"
          />
          <div className="mt-3 flex items-center justify-end gap-2">
            <label htmlFor="vr-board-color" className="text-xs text-gray-300 mr-1">Color</label>
            <input
              id="vr-board-color"
              type="color"
              value={strokeColor}
              onChange={(e) => setStrokeColor(e.target.value)}
              className="h-8 w-8 rounded border border-gray-600 bg-transparent p-0"
              title="Brush color"
            />
            <label htmlFor="vr-board-size" className="text-xs text-gray-300 ml-2">Size</label>
            <input
              id="vr-board-size"
              type="range"
              min={2}
              max={14}
              value={strokeWidth}
              onChange={(e) => setStrokeWidth(Number(e.target.value))}
              className="w-24"
              title="Brush size"
            />
            <button
              onClick={() => setIsEraser((v) => !v)}
              className={`px-3 py-2 rounded-lg text-xs ${
                isEraser ? "bg-amber-600 hover:bg-amber-500" : "bg-gray-700 hover:bg-gray-600"
              } text-white`}
            >
              {isEraser ? "Eraser On" : "Eraser"}
            </button>
            <button
              onClick={() => undoLastStroke().catch(() => {})}
              className="px-3 py-2 rounded-lg text-xs bg-gray-700 hover:bg-gray-600 text-white"
            >
              Undo
            </button>
            <button
              onClick={exportBoardAsImage}
              className="px-3 py-2 rounded-lg text-xs bg-gray-700 hover:bg-gray-600 text-white"
            >
              Export PNG
            </button>
            <button
              onClick={() => {
                clearBoard(false).catch(() => {})
              }}
              className="px-3 py-2 rounded-lg text-xs bg-gray-700 hover:bg-gray-600 text-white"
            >
              Clear Drawing
            </button>
            <button
              onClick={() => {
                clearBoard(true).catch(() => {})
              }}
              className="px-3 py-2 rounded-lg text-xs bg-gray-700 hover:bg-gray-600 text-white"
            >
              Clear All
            </button>
            <button
              onClick={() => pushBoardUpdate(draft).catch(() => {})}
              className="px-3 py-2 rounded-lg text-xs bg-blue-600 hover:bg-blue-500 text-white"
            >
              Publish Notes
            </button>
            <span className="text-[11px] text-gray-300 ml-2">Freeflow writing is live for all participants</span>
          </div>
        </div>
      )}

      <div className="absolute bottom-6 left-1/2 -translate-x-1/2 flex items-center gap-3 bg-black/70 backdrop-blur-md px-5 py-3 rounded-2xl border border-gray-700 z-20">
        <button
          onClick={handleMic}
          title={isMicOn ? "Mute" : "Unmute"}
          className={`flex flex-col items-center gap-1 px-3 py-2 rounded-xl transition text-xs font-medium ${
            isMicOn ? "bg-gray-700 text-white hover:bg-gray-600" : "bg-red-600 text-white hover:bg-red-500"
          }`}
        >
          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            {isMicOn ? (
              <>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M19 10v2a7 7 0 0 1-14 0v-2" />
                <line x1="12" y1="19" x2="12" y2="23" />
                <line x1="8" y1="23" x2="16" y2="23" />
              </>
            ) : (
              <>
                <line x1="1" y1="1" x2="23" y2="23" />
                <path d="M9 9v3a3 3 0 0 0 5.12 2.12M15 9.34V4a3 3 0 0 0-5.94-.6" />
                <path d="M17 16.95A7 7 0 0 1 5 12v-2" />
                <line x1="12" y1="19" x2="12" y2="23" />
                <line x1="8" y1="23" x2="16" y2="23" />
              </>
            )}
          </svg>
          <span>{isMicOn ? "Mute" : "Unmute"}</span>
        </button>

        <button
          onClick={handleCam}
          title={isCamOn ? "Stop Video" : "Start Video"}
          className={`flex flex-col items-center gap-1 px-3 py-2 rounded-xl transition text-xs font-medium ${
            isCamOn ? "bg-gray-700 text-white hover:bg-gray-600" : "bg-red-600 text-white hover:bg-red-500"
          }`}
        >
          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M15 10l4.553-2.069A1 1 0 0121 8.88v6.24a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
            {!isCamOn && <line x1="2" y1="2" x2="22" y2="22" />}
          </svg>
          <span>{isCamOn ? "Stop Video" : "Start Video"}</span>
        </button>

        <button
          onClick={toggleHandRaise}
          title={isHandRaised ? "Lower hand" : "Raise hand"}
          className={`flex flex-col items-center gap-1 px-3 py-2 rounded-xl transition text-xs font-medium ${
            isHandRaised ? "bg-amber-500 text-white hover:bg-amber-400" : "bg-gray-700 text-white hover:bg-gray-600"
          }`}
        >
          <span className="text-base leading-none">✋</span>
          <span>{isHandRaised ? "Lower" : "Raise"}</span>
        </button>

        {isHost && (
          <button
            onClick={() => setBoardOpen((v) => !v)}
            className={`flex flex-col items-center gap-1 px-3 py-2 rounded-xl transition text-xs font-medium ${
              boardOpen ? "bg-blue-600 text-white hover:bg-blue-500" : "bg-gray-700 text-white hover:bg-gray-600"
            }`}
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6M7 4h10a2 2 0 012 2v12a2 2 0 01-2 2H7a2 2 0 01-2-2V6a2 2 0 012-2z" />
            </svg>
            <span>Board</span>
          </button>
        )}

        <button
          onClick={handleEnterVR}
          disabled={xrSupported !== true || isEnteringVR}
          title={xrSupported ? "Enter VR" : "VR unavailable"}
          className={`flex flex-col items-center gap-1 px-3 py-2 rounded-xl transition text-xs font-medium ${
            xrSupported === true && !isEnteringVR
              ? "bg-purple-600 hover:bg-purple-500 text-white"
              : "bg-gray-600 text-gray-300 cursor-not-allowed"
          }`}
        >
          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
          </svg>
          <span>{isEnteringVR ? "Starting..." : "Enter VR"}</span>
        </button>

        <button
          onClick={toggleVRMode}
          className="flex flex-col items-center gap-1 px-3 py-2 rounded-xl bg-gray-700 hover:bg-gray-600 text-white transition text-xs font-medium border border-gray-600"
        >
          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
          </svg>
          <span>Exit VR</span>
        </button>
      </div>

      {xrStatusText && (
        <div className="absolute bottom-2 left-1/2 -translate-x-1/2 text-xs text-amber-200 bg-black/60 border border-amber-500/30 px-3 py-1.5 rounded-lg z-20">
          {xrStatusText}
        </div>
      )}
    </>
  )
}

export default function VRMode() {
  return (
    <div className="fixed inset-0 bg-black z-50 flex flex-col">
      <div className="absolute top-4 left-4 right-4 z-10 flex items-center justify-between pointer-events-none">
        <div className="flex items-center gap-2 bg-black/60 backdrop-blur-sm px-4 py-2 rounded-xl border border-gray-700">
          <span className="w-2 h-2 rounded-full bg-purple-500 animate-pulse" />
          <span className="text-sm text-white font-medium">VR Classroom</span>
        </div>
        <div className="text-xs text-gray-400 bg-black/50 px-3 py-1.5 rounded-lg border border-gray-800">
          Teacher board sync + wall projector active
        </div>
      </div>

      <Canvas
        dpr={[1, 1.5]}
        gl={{
          antialias: true,
          alpha: false,
          powerPreference: "high-performance",
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.02,
        }}
        style={{ width: "100%", height: "100%" }}
        shadows
      >
        <XR store={xrStore}>
          <Suspense fallback={null}>
            <VRScene />
          </Suspense>
        </XR>
      </Canvas>

      <VRControlBar />
    </div>
  )
}
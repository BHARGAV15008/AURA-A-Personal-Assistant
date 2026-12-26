'use client';

import type { ReactNode } from 'react';
import type { GestureId } from '@/lib/gesture-config';

type Finger = 0 | 1;
type Thumb = 'out' | 'in' | 'up' | 'meet';

interface HandShapeProps {
  fingers: [Finger, Finger, Finger, Finger];
  thumb?: Thumb;
  spread?: boolean;
  close?: boolean;
  /** When set, draws the thumb + index pinch; 0 = tips touching, higher = further apart. */
  pinchGap?: number;
  /** Centre of the hand in the parent SVG viewBox. */
  cx?: number;
  cy?: number;
  scale?: number;
  rotate?: number;
  mirror?: boolean;
}

type Pose = Pick<HandShapeProps, 'fingers' | 'thumb' | 'spread' | 'close' | 'pinchGap'>;

const FINGER_ORDER = ['index', 'middle', 'ring', 'pinky'] as const;

const FINGER_GEOMETRY = {
  index: { bx: 26, by: 33, tx: 21, ty: 11 },
  middle: { bx: 33, by: 31, tx: 31, ty: 6 },
  ring: { bx: 40, by: 32, tx: 41, ty: 9 },
  pinky: { bx: 46, by: 35, tx: 51, ty: 20 },
} as const;

const POSE = {
  open: { fingers: [1, 1, 1, 1], thumb: 'out' },
  point: { fingers: [1, 0, 0, 0], thumb: 'in' },
  pinchHold: { fingers: [0, 0, 0, 0], pinchGap: 0 },
  pinchIn: { fingers: [0, 0, 0, 0], pinchGap: 0.4 },
  pinchOut: { fingers: [0, 0, 0, 0], pinchGap: 1.8 },
  fist: { fingers: [0, 0, 0, 0], thumb: 'in' },
  peace: { fingers: [1, 1, 0, 0], thumb: 'in', spread: true },
  twoFinger: { fingers: [1, 1, 0, 0], thumb: 'in', close: true },
  threeFinger: { fingers: [1, 1, 1, 0], thumb: 'in', close: true },
  ok: { fingers: [0, 1, 1, 1], pinchGap: 0 },
  rock: { fingers: [1, 0, 0, 1], thumb: 'out' },
  callMe: { fingers: [0, 0, 0, 1], thumb: 'out' },
  thumbUp: { fingers: [0, 0, 0, 0], thumb: 'up' },
  ily: { fingers: [1, 0, 0, 1], thumb: 'out' },
} satisfies Record<string, Pose>;

/**
 * Stylised palm + five fingers. Fingers can be extended or curled and the
 * thumb/index can form a pinch, so every gesture gets a recognisable pose
 * instead of a generic icon.
 */
function HandShape({
  fingers,
  thumb = 'in',
  spread = false,
  close = false,
  pinchGap,
  cx = 30,
  cy = 32,
  scale = 1,
  rotate = 0,
  mirror = false,
}: HandShapeProps) {
  const sx = scale * (mirror ? -1 : 1);
  const pinching = typeof pinchGap === 'number';
  const gap = pinching ? Math.max(0, pinchGap) : 0;
  const indexTipX = 13 + gap * 2.6;
  const indexTipY = 31 - gap * 4.2;
  const thumbTipX = 13 - gap * 1.4;
  const thumbTipY = 31 - gap * 1.2;

  return (
    <g
      transform={`translate(${cx} ${cy}) rotate(${rotate}) scale(${sx} ${scale}) translate(-30 -32)`}
    >
      {/* Palm */}
      <path
        d="M 19.5 36 C 19.5 32 22.5 30 27 30 L 43 30 C 48.5 30 51 33.5 51 38.5 L 51 49.5 C 51 55.5 46.5 59 40.5 59 L 30.5 59 C 24 59 19.5 55 19.5 49 Z"
        fill="currentColor"
        fillOpacity="0.16"
        stroke="currentColor"
        strokeOpacity="0.85"
        strokeWidth="1.7"
      />

      {/* Fingers */}
      {FINGER_ORDER.map((name, i) => {
        if (pinching && name === 'index') return null;
        const geom = FINGER_GEOMETRY[name];
        const extended = fingers[i] === 1;
        if (!extended) {
          return (
            <circle
              key={name}
              cx={geom.bx}
              cy={geom.by - 2}
              r="3.1"
              fill="currentColor"
              fillOpacity="0.1"
              stroke="currentColor"
              strokeOpacity="0.55"
              strokeWidth="1.6"
            />
          );
        }
        let tx: number = geom.tx;
        let ty: number = geom.ty;
        if (spread && name === 'index') {
          tx = 17;
          ty = 12;
        }
        if (spread && name === 'middle') {
          tx = 37;
          ty = 8;
        }
        if (close && name === 'index') {
          tx = 29;
          ty = 10;
        }
        if (close && name === 'middle') {
          tx = 35;
          ty = 8;
        }
        return (
          <line
            key={name}
            x1={geom.bx}
            y1={geom.by}
            x2={tx}
            y2={ty}
            stroke="currentColor"
            strokeWidth="4.6"
            strokeLinecap="round"
          />
        );
      })}

      {/* Pinch: thumb and index meet (or spread apart with a gap) */}
      {pinching && (
        <>
          <path
            d={`M 26 33 C 25.5 23, ${19 + gap * 2} ${27 - gap * 2.5}, ${indexTipX} ${indexTipY}`}
            fill="none"
            stroke="currentColor"
            strokeWidth="4.4"
            strokeLinecap="round"
          />
          <path
            d={`M 21 45 Q ${17 - gap * 1.5} ${39 - gap * 0.5}, ${thumbTipX} ${thumbTipY}`}
            fill="none"
            stroke="currentColor"
            strokeWidth="4.8"
            strokeLinecap="round"
          />
          {gap > 0.35 ? (
            <>
              <circle cx={indexTipX} cy={indexTipY} r="2.3" fill="currentColor" />
              <circle cx={thumbTipX} cy={thumbTipY} r="2.3" fill="currentColor" />
            </>
          ) : (
            <circle cx="13" cy="31" r="2.4" fill="currentColor" />
          )}
        </>
      )}

      {/* Regular thumb */}
      {!pinching && thumb === 'out' && (
        <line
          x1="22"
          y1="45"
          x2="8.5"
          y2="31.5"
          stroke="currentColor"
          strokeWidth="5"
          strokeLinecap="round"
        />
      )}
      {!pinching && thumb === 'in' && (
        <line
          x1="22"
          y1="45"
          x2="17.5"
          y2="40"
          stroke="currentColor"
          strokeWidth="4.6"
          strokeLinecap="round"
        />
      )}
      {!pinching && thumb === 'up' && (
        <line
          x1="20.5"
          y1="44"
          x2="19.5"
          y2="20"
          stroke="currentColor"
          strokeWidth="5.2"
          strokeLinecap="round"
        />
      )}
      {!pinching && thumb === 'meet' && (
        <path
          d="M 21 45 Q 16 39 13 31"
          fill="none"
          stroke="currentColor"
          strokeWidth="4.8"
          strokeLinecap="round"
        />
      )}
    </g>
  );
}

function CursorArrow({ x, y, size = 1 }: { x: number; y: number; size?: number }) {
  return (
    <path
      transform={`translate(${x} ${y}) scale(${size})`}
      d="M0 0 L0 12 L3.2 8.8 L6.2 14.5 L8.6 13.2 L5.6 7.6 L10.5 7.2 Z"
      fill="currentColor"
    />
  );
}

function ZoomBadge({ x, y, plus }: { x: number; y: number; plus: boolean }) {
  return (
    <g
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
      opacity="0.95"
    >
      <circle cx={x} cy={y} r="6.4" />
      <path d={`M${x + 4.6} ${y + 4.6} L${x + 10} ${y + 10}`} />
      {plus ? (
        <path d={`M${x - 3} ${y} H${x + 3} M${x} ${y - 3} V${y + 3}`} />
      ) : (
        <path d={`M${x - 3} ${y} H${x + 3}`} />
      )}
    </g>
  );
}

// ---------------------------------------------------------------------------
// Symbols (64 × 64) — static hand-pose glyphs per gesture
// ---------------------------------------------------------------------------

const SYMBOLS: Record<GestureId, () => ReactNode> = {
  open_hand: () => (
    <>
      <HandShape {...POSE.open} cx={27} cy={31} scale={0.9} />
      <circle cx="56" cy="24" r="2.2" fill="currentColor" />
      <g stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" fill="none">
        <path d="M56 29 V46 M50 40 L56 47 L62 40" />
      </g>
    </>
  ),
  pointing: () => (
    <>
      <HandShape {...POSE.point} cx={27} cy={33} scale={0.9} />
      <CursorArrow x={52} y={24} size={0.9} />
    </>
  ),
  pinch: () => (
    <>
      <HandShape {...POSE.pinchHold} cx={26} cy={33} scale={0.9} />
      <g fill="currentColor">
        <circle cx="53" cy="24" r="1.7" />
        <circle cx="53" cy="30" r="1.7" />
        <circle cx="53" cy="36" r="1.7" />
      </g>
    </>
  ),
  pinch_in: () => (
    <>
      <HandShape {...POSE.pinchIn} cx={21} cy={34} scale={0.85} />
      <ZoomBadge x={50} y={23} plus={false} />
    </>
  ),
  pinch_out: () => (
    <>
      <HandShape {...POSE.pinchOut} cx={21} cy={34} scale={0.85} />
      <ZoomBadge x={50} y={23} plus />
    </>
  ),
  fist: () => (
    <>
      <HandShape {...POSE.fist} cx={30} cy={32} scale={0.92} />
      <g stroke="currentColor" strokeOpacity="0.55" strokeWidth="1.7" strokeLinecap="round" fill="none">
        <path d="M8 23 Q4 32 8 41" />
        <path d="M56 23 Q60 32 56 41" />
      </g>
    </>
  ),
  peace: () => (
    <>
      <HandShape {...POSE.peace} cx={25} cy={33} scale={0.88} />
      <g stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" fill="none">
        <rect x="45" y="35" width="10" height="10" rx="2" fill="currentColor" fillOpacity="0.12" />
        <rect x="51" y="27" width="10" height="10" rx="2" fill="currentColor" fillOpacity="0.12" />
      </g>
    </>
  ),
  two_hand: () => (
    <>
      <HandShape {...POSE.open} cx={17} cy={30} scale={0.58} />
      <HandShape {...POSE.open} cx={47} cy={30} scale={0.58} mirror />
      <g stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" fill="none" opacity="0.85">
        <path d="M22 55 H42 M38 51 L42 55 L38 59" />
        <path d="M10 59 H30 M14 55 L10 59 L14 63" />
      </g>
    </>
  ),
  two_hand_zoom: () => (
    <>
      <HandShape {...POSE.open} cx={16.5} cy={34} scale={0.57} rotate={14} />
      <HandShape {...POSE.open} cx={47.5} cy={34} scale={0.57} rotate={-14} mirror />
      <g stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" fill="none">
        <path d="M26 10 H16 M20 6 L15 10 L20 14" />
        <path d="M38 10 H48 M44 6 L49 10 L44 14" />
      </g>
    </>
  ),
  drag: () => (
    <>
      <rect x="9" y="3" width="9" height="9" rx="2" fill="currentColor" fillOpacity="0.2" stroke="currentColor" strokeWidth="1.6" />
      <g stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" fill="none">
        <path d="M21 7.5 H40 M36 4 L40 7.5 L36 11" />
      </g>
      <HandShape {...POSE.fist} cx={31} cy={38} scale={0.76} />
    </>
  ),
  thumb_zoom_in: () => (
    <>
      <HandShape {...POSE.pinchOut} cx={21} cy={34} scale={0.85} />
      <ZoomBadge x={50} y={23} plus />
    </>
  ),
  thumb_zoom_out: () => (
    <>
      <HandShape {...POSE.pinchIn} cx={21} cy={34} scale={0.85} />
      <ZoomBadge x={50} y={23} plus={false} />
    </>
  ),
  two_finger_cursor: () => (
    <>
      <HandShape {...POSE.twoFinger} cx={27} cy={33} scale={0.9} />
      <CursorArrow x={52} y={24} size={0.9} />
    </>
  ),
  two_finger_click: () => (
    <>
      <HandShape {...POSE.twoFinger} cx={27} cy={35} scale={0.88} />
      <g stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" fill="none">
        <path d="M51 15 V9 M45 18 L40 14 M57 18 L62 14 M43 25 H38 M59 25 H64" />
      </g>
      <circle cx="51" cy="21" r="2.6" fill="currentColor" />
    </>
  ),
  three_finger_cursor: () => (
    <>
      <HandShape {...POSE.threeFinger} cx={29} cy={34} scale={0.88} />
      <g stroke="currentColor" strokeOpacity="0.6" strokeWidth="1.8" strokeLinecap="round" fill="none">
        <path d="M5 23 H12 M3 31 H10 M6 39 H12" />
      </g>
      <CursorArrow x={51} y={26} size={0.85} />
    </>
  ),
  clap_single: () => (
    <>
      <HandShape {...POSE.open} cx={19} cy={36} scale={0.6} rotate={16} />
      <HandShape {...POSE.open} cx={45} cy={36} scale={0.6} rotate={-16} mirror />
      <g stroke="currentColor" strokeWidth="2" strokeLinecap="round" fill="none">
        <path d="M32 12 V5 M24 15 L19 10 M40 15 L45 10 M20 23 L13 23 M44 23 L51 23" />
      </g>
    </>
  ),
  clap_double: () => (
    <>
      <HandShape {...POSE.open} cx={18} cy={38} scale={0.58} rotate={16} />
      <HandShape {...POSE.open} cx={44} cy={38} scale={0.58} rotate={-16} mirror />
      <g stroke="currentColor" strokeWidth="2" strokeLinecap="round" fill="none">
        <path d="M27 13 V7 M20 16 L16 12 M34 16 L38 12" />
        <path d="M36 18 V12 M29 21 L25 17 M43 21 L47 17" />
      </g>
    </>
  ),
  wave_left: () => (
    <>
      <HandShape {...POSE.open} cx={36} cy={28} scale={0.78} rotate={-10} />
      <g stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" fill="none">
        <path d="M56 56 H20 M27 51 L20 56 L27 61" />
      </g>
    </>
  ),
  wave_right: () => (
    <>
      <HandShape {...POSE.open} cx={28} cy={28} scale={0.78} rotate={10} />
      <g stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" fill="none">
        <path d="M8 56 H44 M37 51 L44 56 L37 61" />
      </g>
    </>
  ),
  grab_release: () => (
    <>
      <HandShape {...POSE.open} cx={26} cy={30} scale={0.85} />
      <g stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" fill="none">
        <path d="M52 22 V40 M46 34 L52 41 L58 34" />
      </g>
    </>
  ),
  ok_sign: () => (
    <>
      <HandShape {...POSE.ok} cx={25} cy={33} scale={0.88} />
      <circle cx="51" cy="30" r="10" fill="currentColor" fillOpacity="0.1" stroke="currentColor" strokeWidth="1.8" />
      <path
        d="M46 30 L50 34 L57 25"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </>
  ),
  rock_sign: () => (
    <>
      <HandShape {...POSE.rock} cx={26} cy={33} scale={0.9} />
      <circle cx="52" cy="25" r="3.2" fill="currentColor" />
      <path d="M55 25 V10" stroke="currentColor" strokeWidth="2" strokeLinecap="round" fill="none" />
      <path d="M55 10 Q61 11 60 17 Q57 13 55 13 Z" fill="currentColor" />
    </>
  ),
  call_me_sign: () => (
    <>
      <HandShape {...POSE.callMe} cx={25} cy={33} scale={0.9} />
      <path d="M47 22 L57 29 L47 36 Z" fill="currentColor" fillOpacity="0.85" />
      <path d="M60 22 V36" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" fill="none" />
    </>
  ),
  thumb_up: () => (
    <>
      <HandShape {...POSE.thumbUp} cx={26} cy={33} scale={0.9} />
      <path
        d="M44 25 H49 L56 18 V40 L49 33 H44 Z"
        fill="currentColor"
        fillOpacity="0.15"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path d="M59 24 Q63 29 59 34" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </>
  ),
  thumb_down: () => (
    <>
      <HandShape {...POSE.thumbUp} cx={26} cy={33} scale={0.9} rotate={180} />
      <path
        d="M44 25 H49 L56 18 V40 L49 33 H44 Z"
        fill="currentColor"
        fillOpacity="0.15"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path d="M59 24 Q63 29 59 34" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </>
  ),
  peace_reverse: () => (
    <>
      <HandShape {...POSE.peace} cx={28} cy={33} scale={0.88} rotate={-14} />
      <path d="M46 22 V36" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" fill="none" />
      <path d="M59 22 L49 29 L59 36 Z" fill="currentColor" fillOpacity="0.85" />
    </>
  ),
  palm_open: () => (
    <>
      <HandShape {...POSE.open} cx={15.5} cy={34} scale={0.55} rotate={8} />
      <HandShape {...POSE.open} cx={48.5} cy={34} scale={0.55} rotate={-8} mirror />
      <polygon
        points="34.99,3.29 39.21,7.51 39.21,13.49 34.99,17.71 29.01,17.71 24.79,13.49 24.79,7.51 29.01,3.29"
        fill="currentColor"
        fillOpacity="0.15"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <rect x="27.5" y="9" width="9" height="3" rx="1" fill="currentColor" />
    </>
  ),
  both_fists: () => (
    <>
      <HandShape {...POSE.fist} cx={17} cy={31} scale={0.6} />
      <HandShape {...POSE.fist} cx={47} cy={31} scale={0.6} mirror />
      <g stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" fill="none">
        <path d="M12 51 L17 56 L22 51" />
        <path d="M42 51 L47 56 L52 51" />
      </g>
    </>
  ),
  both_peace: () => (
    <>
      <HandShape {...POSE.peace} cx={16} cy={33} scale={0.56} />
      <HandShape {...POSE.peace} cx={48} cy={33} scale={0.56} mirror />
      <g stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" fill="none" opacity="0.75">
        <path d="M4 11 V5 H10 M54 5 H60 V11 M60 53 V59 H54 M10 59 H4 V53" />
      </g>
    </>
  ),
  both_thumbs_up: () => (
    <>
      <HandShape {...POSE.thumbUp} cx={16.5} cy={31} scale={0.56} />
      <HandShape {...POSE.thumbUp} cx={47.5} cy={31} scale={0.56} mirror />
      <text
        x="32"
        y="60"
        textAnchor="middle"
        fontSize="9.5"
        fontWeight="800"
        fill="currentColor"
        style={{ fontFamily: 'ui-sans-serif, system-ui, sans-serif' }}
      >
        1:1
      </text>
    </>
  ),
  both_thumbs_down: () => (
    <>
      <HandShape {...POSE.thumbUp} cx={17} cy={30} scale={0.56} rotate={180} />
      <HandShape {...POSE.thumbUp} cx={47} cy={30} scale={0.56} rotate={180} mirror />
      <path d="M22 59 H42" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" fill="none" />
    </>
  ),
  both_index: () => (
    <>
      <HandShape {...POSE.point} cx={18} cy={33} scale={0.56} rotate={26} />
      <HandShape {...POSE.point} cx={46} cy={33} scale={0.56} rotate={-26} mirror />
      <circle cx="32" cy="16" r="5" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <circle cx="32" cy="16" r="1.7" fill="currentColor" />
    </>
  ),
  i_love_you: () => (
    <>
      <HandShape {...POSE.ily} cx={26} cy={33} scale={0.88} />
      <circle cx="51" cy="26" r="9" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <path d="M51 17 A9 9 0 0 1 51 35 Z" fill="currentColor" fillOpacity="0.85" />
    </>
  ),
  palm_fist_stop: () => (
    <>
      <HandShape {...POSE.open} cx={16} cy={34} scale={0.56} rotate={8} />
      <HandShape {...POSE.fist} cx={48} cy={34} scale={0.56} rotate={-8} mirror />
      <polygon
        points="34.68,3.53 38.47,7.32 38.47,12.68 34.68,16.47 29.32,16.47 25.53,12.68 25.53,7.32 29.32,3.53"
        fill="currentColor"
        fillOpacity="0.15"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path d="M28.6 10 H35.4" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" fill="none" />
    </>
  ),
  clap_rhythm: () => (
    <>
      <HandShape {...POSE.open} cx={19} cy={36} scale={0.58} rotate={16} />
      <HandShape {...POSE.open} cx={45} cy={36} scale={0.58} rotate={-16} mirror />
      <g fill="currentColor">
        <circle cx="52" cy="17" r="2.2" />
        <rect x="53.2" y="6" width="1.8" height="11" rx="0.8" />
        <circle cx="58" cy="13" r="2.2" />
        <rect x="59.2" y="3" width="1.8" height="10" rx="0.8" />
      </g>
    </>
  ),
  snap_fingers: () => (
    <>
      <HandShape {...POSE.pinchHold} cx={26} cy={33} scale={0.88} />
      <g stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" fill="none" opacity="0.85">
        <path d="M15 12 V7 M9 15 L5 11 M21 15 L25 11" />
      </g>
      <g stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" fill="none">
        <path d="M58 25 C54 19.5 45 20 42 26 C39 32.5 42 39.5 49 40.5" />
        <path d="M52 25.5 L58.5 25.5 L56.5 19" />
      </g>
    </>
  ),
  prayer_hands: () => (
    <>
      <HandShape {...POSE.open} cx={19} cy={35} scale={0.58} rotate={8} />
      <HandShape {...POSE.open} cx={45} cy={35} scale={0.58} rotate={-8} mirror />
      <g stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" fill="none" opacity="0.7">
        <path d="M32 9 V5 M27 11 L25 8 M37 11 L39 8" />
      </g>
    </>
  ),
  two_hand_scroll: () => (
    <>
      <HandShape {...POSE.open} cx={30} cy={31} scale={0.55} />
      <HandShape {...POSE.open} cx={60} cy={31} scale={0.55} mirror />
      <g stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none">
        <path d="M88 24 L96 16 L104 24 M96 16 V8" />
        <path d="M88 38 L96 46 L104 38 M96 46 V54" />
      </g>
    </>
  ),
  two_hand_click: () => (
    <>
      <HandShape {...POSE.pinchHold} cx={16} cy={33} scale={0.58} mirror />
      <HandShape {...POSE.pinchHold} cx={48} cy={33} scale={0.58} />
      <circle cx="32" cy="24" r="8" fill="none" stroke="currentColor" strokeOpacity="0.5" strokeWidth="1.6" />
      <circle cx="32" cy="24" r="3.4" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <g stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" fill="none">
        <path d="M32 12 V7 M21 24 H16 M43 24 H48 M25 17 L21 13 M39 17 L43 13" />
      </g>
    </>
  ),
};

/** Static hand-pose symbol for a gesture. */
export function GestureSymbol({ id, className }: { id: GestureId; className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} fill="none" aria-hidden="true">
      {SYMBOLS[id]()}
    </svg>
  );
}

// ---------------------------------------------------------------------------
// Small animated demos (120 × 60) — one per gesture
// ---------------------------------------------------------------------------

const CYAN = '#22d3ee';
const AMBER = '#fbbf24';
const ROSE = '#fb7185';
const VIOLET = '#a78bfa';
const EMERALD = '#34d399';

const DEMOS: Record<GestureId, () => ReactNode> = {
  open_hand: () => (
    <>
      <HandShape {...POSE.open} cx={34} cy={29} scale={0.72} />
      <g stroke={AMBER} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" fill="none">
        <path d="M92 14 V40 M85 33 L92 40 L99 33" />
      </g>
      <circle cx="92" cy="47" r="4" fill="none" stroke={AMBER} strokeWidth="1.6" className="gd-pulse" />
    </>
  ),
  pointing: () => (
    <>
      <line x1="14" y1="51" x2="106" y2="51" stroke="currentColor" strokeOpacity="0.18" strokeDasharray="3 4" />
      <g className="gd-slide-x">
        <HandShape {...POSE.point} cx={46} cy={31} scale={0.74} />
      </g>
      <g className="gd-fade">
        <CursorArrow x={95} y={23} size={0.95} />
      </g>
    </>
  ),
  pinch: () => (
    <>
      <HandShape {...POSE.pinchHold} cx={34} cy={31} scale={0.74} />
      <circle cx="21.4" cy="30.3" r="4.5" fill="none" stroke={VIOLET} strokeWidth="1.8" className="gd-pulse" />
      <g className="gd-pop">
        <rect x="74" y="14" width="32" height="32" rx="5" fill="rgba(139,92,246,0.12)" stroke={VIOLET} strokeWidth="1.7" />
        <path d="M82 24 H98 M82 30 H94 M82 36 H98" stroke={VIOLET} strokeWidth="1.8" strokeLinecap="round" />
      </g>
    </>
  ),
  pinch_in: () => (
    <>
      <HandShape {...POSE.pinchIn} cx={32} cy={31} scale={0.72} />
      <g stroke={CYAN} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none">
        <path d="M76 16 H86 M82 11 L87 16 L82 21" />
        <path d="M108 16 H98 M102 11 L97 16 L102 21" />
      </g>
      <circle cx="82" cy="38" r="5" fill="rgba(34,211,238,0.15)" stroke={CYAN} strokeWidth="1.8" className="gd-close-l" />
      <circle cx="102" cy="38" r="5" fill="rgba(34,211,238,0.15)" stroke={CYAN} strokeWidth="1.8" className="gd-close-r" />
    </>
  ),
  pinch_out: () => (
    <>
      <HandShape {...POSE.pinchOut} cx={32} cy={31} scale={0.72} />
      <g stroke={CYAN} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none">
        <path d="M86 16 H76 M80 11 L75 16 L80 21" />
        <path d="M98 16 H108 M104 11 L109 16 L104 21" />
      </g>
      <circle cx="91" cy="38" r="5" fill="rgba(34,211,238,0.15)" stroke={CYAN} strokeWidth="1.8" className="gd-open-l" />
      <circle cx="93" cy="38" r="5" fill="rgba(34,211,238,0.15)" stroke={CYAN} strokeWidth="1.8" className="gd-open-r" />
    </>
  ),
  fist: () => (
    <>
      <g className="gd-squeeze">
        <HandShape {...POSE.fist} cx={38} cy={31} scale={0.74} />
      </g>
      <g stroke={AMBER} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" className="gd-pulse">
        <rect x="78" y="17" width="28" height="28" rx="5" />
        <path d="M86 25 H98 M86 31 H98 M86 37 H98" />
      </g>
    </>
  ),
  peace: () => (
    <>
      <HandShape {...POSE.peace} cx={34} cy={31} scale={0.74} />
      <g className="gd-pop" stroke={CYAN} strokeWidth="2" strokeLinejoin="round" fill="none">
        <rect x="76" y="14" width="20" height="20" rx="4" fill="rgba(34,211,238,0.1)" />
        <rect x="84" y="24" width="20" height="20" rx="4" fill="#020617" />
      </g>
    </>
  ),
  two_hand: () => (
    <>
      <g className="gd-clap-l">
        <HandShape {...POSE.open} cx={38} cy={31} scale={0.6} />
      </g>
      <g className="gd-clap-r">
        <HandShape {...POSE.open} cx={82} cy={31} scale={0.6} mirror />
      </g>
      <g stroke={VIOLET} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" className="gd-fade">
        <path d="M52 13 H68 M63 9 L68 13 L63 17" />
        <path d="M68 21 H52 M57 17 L52 21 L57 25" />
      </g>
    </>
  ),
  two_hand_zoom: () => (
    <>
      <g className="gd-open-l">
        <HandShape {...POSE.open} cx={38} cy={31} scale={0.58} rotate={8} />
      </g>
      <g className="gd-open-r">
        <HandShape {...POSE.open} cx={82} cy={31} scale={0.58} rotate={-8} mirror />
      </g>
      <g stroke={CYAN} strokeWidth="2" strokeLinecap="round" fill="rgba(34,211,238,0.1)">
        <circle cx="60" cy="30" r="5.5" />
        <path d="M64.4 34.4 L69 39" fill="none" />
        <path d="M57.5 30 H62.5 M60 27.5 V32.5" fill="none" />
      </g>
    </>
  ),
  drag: () => (
    <>
      <g stroke={CYAN} strokeOpacity="0.55" strokeWidth="1.5" strokeDasharray="3 3" fill="none">
        <rect x="72" y="12" width="12" height="12" rx="2.5" />
      </g>
      <g className="gd-drag">
        <HandShape {...POSE.fist} cx={48} cy={35} scale={0.64} />
        <rect x="53" y="9" width="11" height="11" rx="2.5" fill="rgba(251,191,36,0.25)" stroke={AMBER} strokeWidth="1.8" />
      </g>
      <path d="M16 52 H100" stroke="currentColor" strokeOpacity="0.18" strokeDasharray="3 4" />
    </>
  ),
  thumb_zoom_in: () => (
    <>
      <HandShape {...POSE.pinchOut} cx={34} cy={31} scale={0.72} />
      <g className="gd-zoom-pulse" stroke={CYAN} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="88" cy="28" r="12" fill="rgba(34,211,238,0.08)" />
        <path d="M98 38 L108 48" />
        <path d="M82 28 H94 M88 22 V34" />
      </g>
    </>
  ),
  thumb_zoom_out: () => (
    <>
      <HandShape {...POSE.pinchIn} cx={34} cy={31} scale={0.72} />
      <g className="gd-zoom-pulse" stroke={CYAN} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="88" cy="28" r="12" fill="rgba(34,211,238,0.08)" />
        <path d="M98 38 L108 48" />
        <path d="M82 28 H94" />
      </g>
    </>
  ),
  two_finger_cursor: () => (
    <>
      <line x1="14" y1="51" x2="106" y2="51" stroke="currentColor" strokeOpacity="0.18" strokeDasharray="3 4" />
      <g className="gd-slide-x">
        <HandShape {...POSE.twoFinger} cx={46} cy={31} scale={0.74} />
      </g>
      <g className="gd-fade">
        <CursorArrow x={95} y={23} size={0.95} />
      </g>
    </>
  ),
  two_finger_click: () => (
    <>
      <HandShape {...POSE.twoFinger} cx={40} cy={31} scale={0.74} />
      <g transform="translate(46 16)">
        <circle r="9" stroke={AMBER} strokeWidth="1.8" className="gd-ripple" />
        <circle r="9" stroke={AMBER} strokeWidth="1.8" className="gd-ripple gd-delay" />
        <circle r="2.6" fill={AMBER} className="gd-pulse" />
      </g>
    </>
  ),
  three_finger_cursor: () => (
    <>
      <line x1="14" y1="52" x2="106" y2="52" stroke="currentColor" strokeOpacity="0.18" strokeDasharray="3 4" />
      <g stroke={CYAN} strokeWidth="1.8" strokeLinecap="round" className="gd-fade">
        <path d="M4 24 H12 M2 31 H10 M5 38 H12" />
      </g>
      <g className="gd-slide-x-fast">
        <HandShape {...POSE.threeFinger} cx={56} cy={31} scale={0.74} />
      </g>
    </>
  ),
  clap_single: () => (
    <>
      <g className="gd-clap-l">
        <HandShape {...POSE.open} cx={45} cy={33} scale={0.6} rotate={18} />
      </g>
      <g className="gd-clap-r">
        <HandShape {...POSE.open} cx={75} cy={33} scale={0.6} rotate={-18} mirror />
      </g>
      <g className="gd-burst" stroke={AMBER} strokeWidth="2" strokeLinecap="round">
        <path d="M60 12 V6 M50 14 L45 10 M70 14 L75 10 M46 22 L40 22 M74 22 L80 22" />
      </g>
    </>
  ),
  clap_double: () => (
    <>
      <g className="gd-clap-l">
        <HandShape {...POSE.open} cx={45} cy={34} scale={0.6} rotate={18} />
      </g>
      <g className="gd-clap-r">
        <HandShape {...POSE.open} cx={75} cy={34} scale={0.6} rotate={-18} mirror />
      </g>
      <g className="gd-burst" stroke={AMBER} strokeWidth="2" strokeLinecap="round">
        <path d="M60 13 V8 M52 15 L48 12 M68 15 L72 12 M49 22 L44 22 M71 22 L76 22" />
      </g>
      <g className="gd-burst gd-delay" stroke={AMBER} strokeWidth="2" strokeLinecap="round">
        <path d="M60 13 V8 M52 15 L48 12 M68 15 L72 12 M49 22 L44 22 M71 22 L76 22" />
      </g>
      <text
        x="105"
        y="16"
        textAnchor="middle"
        fontSize="9"
        fontWeight="700"
        fill={AMBER}
        style={{ fontFamily: 'ui-sans-serif, system-ui, sans-serif' }}
      >
        ×2
      </text>
    </>
  ),
  wave_left: () => (
    <>
      <g className="gd-wave-left">
        <HandShape {...POSE.open} cx={66} cy={30} scale={0.74} rotate={-8} />
      </g>
      <g className="gd-fade" stroke={CYAN} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" fill="none">
        <path d="M24 30 H8 M14 24 L8 30 L14 36" />
      </g>
    </>
  ),
  wave_right: () => (
    <>
      <g className="gd-wave-right">
        <HandShape {...POSE.open} cx={54} cy={30} scale={0.74} rotate={8} />
      </g>
      <g className="gd-fade" stroke={CYAN} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" fill="none">
        <path d="M96 30 H112 M106 24 L112 30 L106 36" />
      </g>
    </>
  ),
  grab_release: () => (
    <>
      <g className="gd-bob">
        <HandShape {...POSE.open} cx={42} cy={27} scale={0.7} />
      </g>
      <circle cx="84" cy="12" r="3" fill={AMBER} className="gd-drop" />
      <circle cx="94" cy="35" r="5" fill="none" stroke={AMBER} strokeWidth="1.8" className="gd-pulse" />
    </>
  ),
  ok_sign: () => (
    <>
      <HandShape {...POSE.ok} cx={42} cy={31} scale={0.74} />
      <g className="gd-pop">
        <circle cx="90" cy="30" r="13" fill="rgba(52,211,153,0.12)" stroke={EMERALD} strokeWidth="2.2" />
        <path
          d="M84 30 L88.5 34.5 L96.5 24"
          fill="none"
          stroke={EMERALD}
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
    </>
  ),
  rock_sign: () => (
    <>
      <HandShape {...POSE.rock} cx={40} cy={31} scale={0.74} />
      <g className="gd-fade">
        <rect x="78" y="16" width="30" height="28" rx="6" fill="rgba(167,139,250,0.12)" stroke={VIOLET} strokeWidth="2" />
        <path d="M88 22 L98 30 L88 38 Z" fill={VIOLET} />
      </g>
    </>
  ),
  call_me_sign: () => (
    <>
      <HandShape {...POSE.callMe} cx={38} cy={31} scale={0.74} />
      <g className="gd-slide-x-soft" fill={CYAN}>
        <path d="M80 21 L92 30 L80 39 Z" />
        <rect x="96" y="21" width="4" height="18" rx="1.5" />
      </g>
    </>
  ),
  thumb_up: () => (
    <>
      <HandShape {...POSE.thumbUp} cx={38} cy={31} scale={0.74} />
      <g stroke={CYAN} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M78 26 H84 L92 18 V44 L84 36 H78 Z" fill="rgba(34,211,238,0.12)" />
        <path d="M98 24 Q103 31 98 38" className="gd-fade" fill="none" />
        <path d="M104 19 Q111 31 104 43" className="gd-fade gd-delay" fill="none" />
      </g>
    </>
  ),
  thumb_down: () => (
    <>
      <HandShape {...POSE.thumbUp} cx={38} cy={31} scale={0.74} rotate={180} />
      <g stroke={CYAN} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M78 26 H84 L92 18 V44 L84 36 H78 Z" fill="rgba(34,211,238,0.12)" />
        <path d="M98 24 Q103 31 98 38" className="gd-fade" fill="none" />
      </g>
    </>
  ),
  peace_reverse: () => (
    <>
      <HandShape {...POSE.peace} cx={40} cy={31} scale={0.74} rotate={-10} />
      <g className="gd-slide-x-soft" stroke={VIOLET} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M68 21 V39" />
        <path d="M86 21 L74 30 L86 39 Z" fill="rgba(167,139,250,0.15)" />
      </g>
    </>
  ),
  palm_open: () => (
    <>
      <HandShape {...POSE.open} cx={32} cy={32} scale={0.58} rotate={10} />
      <HandShape {...POSE.open} cx={88} cy={32} scale={0.58} rotate={-10} mirror />
      <g className="gd-pulse">
        <polygon
          points="62.99,21.79 67.21,26.01 67.21,31.99 62.99,36.21 57.01,36.21 52.79,31.99 52.79,26.01 57.01,21.79"
          fill="rgba(251,113,133,0.15)"
          stroke={ROSE}
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <rect x="55.5" y="27.2" width="9" height="3.6" rx="1" fill={ROSE} />
      </g>
    </>
  ),
  both_fists: () => (
    <>
      <g className="gd-bob">
        <HandShape {...POSE.fist} cx={38} cy={26} scale={0.6} />
      </g>
      <g className="gd-bob gd-delay">
        <HandShape {...POSE.fist} cx={82} cy={26} scale={0.6} mirror />
      </g>
      <g stroke={CYAN} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none">
        <path d="M32 42 L38 48 L44 42" className="gd-fade" />
        <path d="M76 42 L82 48 L88 42" className="gd-fade gd-delay" />
        <path d="M26 53 H94" strokeOpacity="0.6" />
      </g>
    </>
  ),
  both_peace: () => (
    <>
      <HandShape {...POSE.peace} cx={38} cy={31} scale={0.6} />
      <HandShape {...POSE.peace} cx={82} cy={31} scale={0.6} mirror />
      <g stroke={CYAN} strokeWidth="1.8" strokeLinecap="round" fill="none" opacity="0.75">
        <path d="M14 16 V9 H21 M106 16 V9 H99 M14 46 V53 H21 M106 46 V53 H99" />
      </g>
      <rect x="3" y="3" width="114" height="54" rx="8" fill="#ffffff" className="gd-flash" opacity={0} />
    </>
  ),
  both_thumbs_up: () => (
    <>
      <HandShape {...POSE.thumbUp} cx={32} cy={31} scale={0.6} />
      <HandShape {...POSE.thumbUp} cx={88} cy={31} scale={0.6} mirror />
      <text
        x="60"
        y="35"
        textAnchor="middle"
        fontSize="15"
        fontWeight="800"
        fill={CYAN}
        className="gd-pop"
        style={{ fontFamily: 'ui-sans-serif, system-ui, sans-serif' }}
      >
        1:1
      </text>
    </>
  ),
  both_thumbs_down: () => (
    <>
      <HandShape {...POSE.thumbUp} cx={36} cy={29} scale={0.6} rotate={180} />
      <HandShape {...POSE.thumbUp} cx={84} cy={29} scale={0.6} rotate={180} mirror />
      <g stroke={AMBER} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" fill="none" className="gd-bob">
        <path d="M50 45 L60 52 L70 45" />
      </g>
    </>
  ),
  both_index: () => (
    <>
      <HandShape {...POSE.point} cx={34} cy={31} scale={0.64} rotate={20} />
      <HandShape {...POSE.point} cx={86} cy={31} scale={0.64} rotate={-20} mirror />
      <g className="gd-pulse">
        <circle cx="60" cy="22" r="8" fill="none" stroke={CYAN} strokeWidth="2" />
        <circle cx="60" cy="22" r="2.8" fill={CYAN} />
      </g>
    </>
  ),
  i_love_you: () => (
    <>
      <HandShape {...POSE.ily} cx={38} cy={31} scale={0.74} />
      <g className="gd-fade">
        <circle cx="90" cy="30" r="12" fill="none" stroke={AMBER} strokeWidth="2.2" />
        <path d="M90 18 A12 12 0 0 1 90 42 Z" fill={AMBER} fillOpacity="0.75" />
        <g stroke={AMBER} strokeWidth="1.8" strokeLinecap="round">
          <path d="M90 12 V8 M76 30 H72 M104 30 H108 M80 20 L77 17 M100 20 L103 17 M80 40 L77 43 M100 40 L103 43" />
        </g>
      </g>
    </>
  ),
  palm_fist_stop: () => (
    <>
      <HandShape {...POSE.open} cx={36} cy={31} scale={0.62} />
      <HandShape {...POSE.fist} cx={84} cy={31} scale={0.62} />
      <g className="gd-pulse">
        <circle cx="60" cy="30" r="9" fill="rgba(251,113,133,0.12)" stroke={ROSE} strokeWidth="2" />
        <rect x="55" y="27.5" width="10" height="5" rx="1.2" fill={ROSE} />
      </g>
    </>
  ),
  clap_rhythm: () => (
    <>
      <g className="gd-clap-l gd-fast">
        <HandShape {...POSE.open} cx={45} cy={33} scale={0.6} rotate={18} />
      </g>
      <g className="gd-clap-r gd-fast">
        <HandShape {...POSE.open} cx={75} cy={33} scale={0.6} rotate={-18} mirror />
      </g>
      <g fill={VIOLET} className="gd-bob">
        <circle cx="98" cy="20" r="3" />
        <rect x="99.6" y="8" width="2.4" height="12" rx="1" />
        <path d="M102 8 Q108 9 108 15 Q105 11 102 11 Z" />
      </g>
      <g fill={CYAN} className="gd-bob gd-delay">
        <circle cx="17" cy="15" r="2.6" />
        <rect x="18.4" y="5" width="2.1" height="10" rx="1" />
      </g>
    </>
  ),
  snap_fingers: () => (
    <>
      <HandShape {...POSE.pinchHold} cx={38} cy={31} scale={0.74} />
      <g stroke={AMBER} strokeWidth="1.8" strokeLinecap="round" className="gd-burst">
        <path d="M22 8 V3 M15 12 L11 8 M29 12 L33 8 M13 22 H8 M31 22 H36" />
      </g>
      <g
        className="gd-spin gd-slow"
        stroke={CYAN}
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      >
        <path d="M98 25 C94 19 85 20 82 27 C79 34 83 41 90 42" />
        <path d="M92 26 L98.6 25.6 L96 19" />
      </g>
    </>
  ),
  prayer_hands: () => (
    <>
      <g className="gd-bob">
        <HandShape {...POSE.open} cx={40} cy={31} scale={0.58} rotate={8} />
        <HandShape {...POSE.open} cx={72} cy={31} scale={0.58} rotate={-8} mirror />
      </g>
      <g className="gd-pop">
        <circle cx="101" cy="30" r="9" fill="rgba(52,211,153,0.12)" stroke={EMERALD} strokeWidth="2" />
        <path
          d="M96.5 30 L99.5 33 L105 25.5"
          fill="none"
          stroke={EMERALD}
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
    </>
  ),
  two_hand_scroll: () => (
    <>
      <g className="gd-slide-y">
        <HandShape {...POSE.open} cx={34} cy={31} scale={0.56} />
        <HandShape {...POSE.open} cx={64} cy={31} scale={0.56} mirror />
      </g>
      <g stroke={CYAN} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" className="gd-fade">
        <path d="M88 24 L96 16 L104 24 M96 16 V8" />
        <path d="M88 38 L96 46 L104 38 M96 46 V54" />
      </g>
    </>
  ),
  two_hand_click: () => (
    <>
      <HandShape {...POSE.pinchHold} cx={32} cy={31} scale={0.62} mirror />
      <HandShape {...POSE.pinchHold} cx={88} cy={31} scale={0.62} />
      <g transform="translate(60 30)">
        <circle r="11" stroke={AMBER} strokeWidth="1.8" className="gd-ripple" />
        <circle r="11" stroke={AMBER} strokeWidth="1.8" className="gd-ripple gd-delay" />
        <circle r="3" fill={AMBER} className="gd-pulse" />
      </g>
    </>
  ),
};

/** Small animated demo illustrating how a gesture is performed. */
export function GestureDemo({ id, className }: { id: GestureId; className?: string }) {
  return (
    <svg viewBox="0 0 120 60" className={className} fill="none" aria-hidden="true">
      <rect
        x="0.5"
        y="0.5"
        width="119"
        height="59"
        rx="9"
        fill="rgba(2,6,23,0.72)"
        stroke="rgba(148,163,184,0.25)"
      />
      {DEMOS[id]()}
    </svg>
  );
}

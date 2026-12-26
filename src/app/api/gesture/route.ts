import {
  getPointerCapabilities,
  pointerClick,
  pointerMoveNormalized,
  pointerMoveRelative,
  pointerPress,
  pointerRelease,
  pointerReleaseAll,
  pointerScroll,
  type PointerButton,
} from '@/lib/pointer';
import {
  desktopKeys,
  desktopZoom,
  mediaControl,
  takeScreenshot,
  windowAction,
} from '@/lib/desktop';

export const runtime = 'nodejs';

/**
 * Gesture execution backend.
 *
 * GET reports real pointer capabilities (backend, outputs, bounds, notes).
 * POST executes an allow-listed pointer/desktop command; middleware enforces
 * the biometric session gate (403 without a verified voice/face session).
 */

export async function GET() {
  const pointer = await getPointerCapabilities();
  return Response.json({
    ok: true,
    pointer,
    timestamp: Date.now(),
  });
}

const POINTER_BUTTONS = new Set<PointerButton>(['left', 'right', 'middle']);

function parseButton(value: unknown, fallback: PointerButton = 'left'): PointerButton | null {
  if (value === undefined) return fallback;
  if (typeof value === 'string' && POINTER_BUTTONS.has(value as PointerButton)) return value as PointerButton;
  return null;
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body.action !== 'string') {
    return Response.json({ ok: false, error: 'Missing action.' }, { status: 400 });
  }
  const action = body.action;

  // ---- Low-level pointer actions (cursor movement, buttons, scroll) ----
  if (action === 'pointer_move') {
    const x = Number(body.x);
    const y = Number(body.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      return Response.json({ ok: false, error: 'x and y (normalized 0..1) are required.' }, { status: 400 });
    }
    const res = await pointerMoveNormalized(x, y);
    return Response.json(res, { status: res.ok ? 200 : 503 });
  }

  if (action === 'pointer_move_relative') {
    const dx = Number(body.dx);
    const dy = Number(body.dy);
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) {
      return Response.json({ ok: false, error: 'dx and dy are required.' }, { status: 400 });
    }
    const res = await pointerMoveRelative(dx, dy);
    return Response.json(res, { status: res.ok ? 200 : 503 });
  }

  if (action === 'pointer_click') {
    const button = parseButton(body.button, 'left');
    if (!button) return Response.json({ ok: false, error: 'Invalid pointer button.' }, { status: 400 });
    const clicks = body.clicks === undefined ? 1 : Number(body.clicks);
    const res = await pointerClick(button, Number.isFinite(clicks) ? clicks : 1);
    return Response.json(res, { status: res.ok ? 200 : 503 });
  }

  if (action === 'pointer_press') {
    const button = parseButton(body.button, 'left');
    if (!button) return Response.json({ ok: false, error: 'Invalid pointer button.' }, { status: 400 });
    const res = await pointerPress(button);
    return Response.json(res, { status: res.ok ? 200 : 503 });
  }

  if (action === 'pointer_release') {
    const button = body.button === undefined ? undefined : parseButton(body.button);
    if (body.button !== undefined && !button) {
      return Response.json({ ok: false, error: 'Invalid pointer button.' }, { status: 400 });
    }
    const res = await pointerRelease(button ?? undefined);
    return Response.json(res, { status: res.ok ? 200 : 503 });
  }

  if (action === 'pointer_release_all') {
    const res = await pointerReleaseAll();
    return Response.json(res, { status: res.ok ? 200 : 503 });
  }

  if (action === 'pointer_scroll') {
    const direction = String(body.direction || '');
    if (!['up', 'down', 'left', 'right'].includes(direction)) {
      return Response.json({ ok: false, error: 'direction must be up/down/left/right.' }, { status: 400 });
    }
    const steps = body.steps === undefined ? 1 : Number(body.steps);
    const res = await pointerScroll(
      direction as 'up' | 'down' | 'left' | 'right',
      Number.isFinite(steps) ? steps : 1
    );
    return Response.json(res, { status: res.ok ? 200 : 503 });
  }

  // ---- High-level mapped command actions ----
  if (action === 'command') {
    const command = typeof body.command === 'string' ? body.command : '';
    const direction = typeof body.direction === 'string' ? body.direction : '';

    switch (command) {
      case 'click':
      case 'select': {
        const res = await pointerClick('left');
        return Response.json(res, { status: res.ok ? 200 : 503 });
      }
      case 'right_click':
      case 'context_menu': {
        const res = await pointerClick('right');
        return Response.json(res, { status: res.ok ? 200 : 503 });
      }
      case 'drag_start': {
        const res = await pointerPress('left');
        return Response.json(res, { status: res.ok ? 200 : 503 });
      }
      case 'drop':
      case 'drop_item':
      case 'release': {
        const res = await pointerRelease('left');
        return Response.json(res, { status: res.ok ? 200 : 503 });
      }
      case 'copy':
      case 'cut':
      case 'paste':
      case 'select_all':
      case 'undo': {
        const combo =
          command === 'copy'
            ? 'ctrl+c'
            : command === 'cut'
              ? 'ctrl+x'
              : command === 'paste'
                ? 'ctrl+v'
                : command === 'select_all'
                  ? 'ctrl+a'
                  : 'ctrl+z';
        const res = await desktopKeys(combo);
        return Response.json({ ok: res.ok, message: res.message, data: res.data }, { status: res.ok ? 200 : 503 });
      }
      case 'confirm': {
        const res = await desktopKeys('enter');
        return Response.json({ ok: res.ok, message: res.message, data: res.data }, { status: res.ok ? 200 : 503 });
      }
      case 'zoom_in':
      case 'content_zoom_in': {
        const res = await desktopZoom('in');
        return Response.json({ ok: res.ok, message: res.message, data: res.data }, { status: res.ok ? 200 : 503 });
      }
      case 'zoom_out':
      case 'content_zoom_out': {
        const res = await desktopZoom('out');
        return Response.json({ ok: res.ok, message: res.message, data: res.data }, { status: res.ok ? 200 : 503 });
      }
      case 'zoom_reset': {
        const res = await desktopZoom('reset');
        return Response.json({ ok: res.ok, message: res.message, data: res.data }, { status: res.ok ? 200 : 503 });
      }
      case 'interface_zoom': {
        if (direction !== 'in' && direction !== 'out' && direction !== 'reset') {
          return Response.json({ ok: false, error: 'interface_zoom needs direction in/out/reset.' }, { status: 400 });
        }
        const res = await desktopZoom(direction);
        return Response.json({ ok: res.ok, message: res.message, data: res.data }, { status: res.ok ? 200 : 503 });
      }
      case 'scroll':
      case 'scroll_up':
      case 'scroll_down': {
        const dir = command === 'scroll_up' ? 'up' : command === 'scroll_down' ? 'down' : direction === 'down' ? 'down' : 'up';
        const steps = body.steps === undefined ? 1 : Number(body.steps);
        const res = await pointerScroll(dir, Number.isFinite(steps) ? steps : 1);
        return Response.json(res, { status: res.ok ? 200 : 503 });
      }
      case 'media_play_pause':
      case 'media_next':
      case 'volume_up':
      case 'volume_down': {
        const mediaAction =
          command === 'media_play_pause'
            ? 'play_pause'
            : command === 'media_next'
              ? 'next'
              : command === 'volume_up'
                ? 'volume_up'
                : 'volume_down';
        const res = await mediaControl(mediaAction);
        return Response.json({ ok: res.ok, message: res.message, data: res.data }, { status: res.ok ? 200 : 503 });
      }
      case 'screenshot': {
        const res = await takeScreenshot('gesture');
        return Response.json({ ok: res.ok, message: res.message, data: res.data }, { status: res.ok ? 200 : 503 });
      }
      case 'switch_app':
      case 'next_tab': {
        const res = await windowAction('next');
        return Response.json({ ok: res.ok, message: res.message, data: res.data }, { status: res.ok ? 200 : 503 });
      }
      case 'prev_tab': {
        const res = await windowAction('prev');
        return Response.json({ ok: res.ok, message: res.message, data: res.data }, { status: res.ok ? 200 : 503 });
      }
      case 'minimize_window': {
        const res = await windowAction('minimize');
        return Response.json({ ok: res.ok, message: res.message, data: res.data }, { status: res.ok ? 200 : 503 });
      }
      case 'minimize_all': {
        const res = await windowAction('minimize_all');
        return Response.json({ ok: res.ok, message: res.message, data: res.data }, { status: res.ok ? 200 : 503 });
      }
      case 'close_window': {
        const res = await windowAction('close');
        return Response.json({ ok: res.ok, message: res.message, data: res.data }, { status: res.ok ? 200 : 503 });
      }
      case 'emergency_stop': {
        const res = await pointerReleaseAll();
        return Response.json({ ok: true, message: `Emergency stop: ${res.message}`, data: res.data });
      }
      case 'noop': {
        return Response.json({ ok: true, message: 'No action.' });
      }
      default:
        return Response.json({ ok: false, error: `Unsupported gesture command: ${command}` }, { status: 400 });
    }
  }

  return Response.json({ ok: false, error: `Unknown gesture action: ${action}` }, { status: 400 });
}

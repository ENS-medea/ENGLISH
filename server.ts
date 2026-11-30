import crypto from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { WebSocket, WebSocketServer } from 'ws';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const PRESENTER_PASSWORD = process.env.PRESENTER_PASSWORD || '123456';

interface CanvasElement {
  id: string;
  type: 'text' | 'icon' | 'shape';
  x: number;
  y: number;
  width: number;
  height: number;
  text?: string;
  fontSize?: number;
  fontWeight?: 'normal' | 'bold';
  textAlign?: 'right' | 'center' | 'left';
  iconName?: string;
  shapeVariant?: string;
  color: string;
  bgColor?: string;
  borderColor?: string;
  opacity?: number;
  zIndex: number;
}

interface CanvasState {
  elements: CanvasElement[];
  viewport: {
    focusX: number;
    focusY: number;
    syncActive: boolean;
  };
  laser: {
    active: boolean;
    x: number;
    y: number;
  };
  updatedAt: number;
}

let serverCanvasState: CanvasState = {
  elements: [],
  viewport: {
    focusX: 0.5,
    focusY: 0.18,
    syncActive: false,
  },
  laser: {
    active: false,
    x: 800,
    y: 400,
  },
  updatedAt: Date.now(),
};

const activeTokens = new Set<string>();

function sanitizeElement(raw: unknown): CanvasElement | null {
  if (!raw || typeof raw !== 'object') return null;
  const el = raw as Partial<CanvasElement>;
  if (
    typeof el.id !== 'string' ||
    (el.type !== 'text' && el.type !== 'icon' && el.type !== 'shape')
  ) {
    return null;
  }

  return {
    id: el.id.slice(0, 64),
    type: el.type,
    x: typeof el.x === 'number' && Number.isFinite(el.x) ? Math.max(-200, Math.min(2000, el.x)) : 400,
    y: typeof el.y === 'number' && Number.isFinite(el.y) ? Math.max(-200, Math.min(3200, el.y)) : 300,
    width: typeof el.width === 'number' && Number.isFinite(el.width) ? Math.max(24, Math.min(1400, el.width)) : 200,
    height: typeof el.height === 'number' && Number.isFinite(el.height) ? Math.max(12, Math.min(1400, el.height)) : 80,
    text: typeof el.text === 'string' ? el.text.slice(0, 2000) : undefined,
    fontSize: typeof el.fontSize === 'number' && Number.isFinite(el.fontSize) ? Math.max(12, Math.min(120, el.fontSize)) : undefined,
    fontWeight: el.fontWeight === 'bold' ? 'bold' : el.fontWeight === 'normal' ? 'normal' : undefined,
    textAlign: el.textAlign === 'left' || el.textAlign === 'center' || el.textAlign === 'right' ? el.textAlign : undefined,
    iconName: typeof el.iconName === 'string' ? el.iconName.slice(0, 48) : undefined,
    shapeVariant: typeof el.shapeVariant === 'string' ? el.shapeVariant.slice(0, 48) : undefined,
    color: typeof el.color === 'string' ? el.color.slice(0, 32) : '#1C1917',
    bgColor: typeof el.bgColor === 'string' ? el.bgColor.slice(0, 32) : undefined,
    borderColor: typeof el.borderColor === 'string' ? el.borderColor.slice(0, 32) : undefined,
    opacity: typeof el.opacity === 'number' && Number.isFinite(el.opacity) ? Math.max(0.1, Math.min(1, el.opacity)) : 1,
    zIndex: typeof el.zIndex === 'number' && Number.isFinite(el.zIndex) ? Math.max(1, Math.min(10000, Math.round(el.zIndex))) : 1,
  };
}

function sanitizeState(input: Partial<CanvasState>): CanvasState {
  const elements = Array.isArray(input.elements)
    ? input.elements
        .slice(0, 150)
        .map(sanitizeElement)
        .filter((item): item is CanvasElement => item !== null)
    : serverCanvasState.elements;

  const focusX =
    typeof input.viewport?.focusX === 'number' &&
    Number.isFinite(input.viewport.focusX)
      ? Math.max(0, Math.min(1, input.viewport.focusX))
      : serverCanvasState.viewport.focusX;

  const focusY =
    typeof input.viewport?.focusY === 'number' &&
    Number.isFinite(input.viewport.focusY)
      ? Math.max(0, Math.min(1, input.viewport.focusY))
      : serverCanvasState.viewport.focusY;

  const syncActive =
    typeof input.viewport?.syncActive === 'boolean'
      ? input.viewport.syncActive
      : serverCanvasState.viewport.syncActive;

  const laserActive =
    typeof input.laser?.active === 'boolean'
      ? input.laser.active
      : serverCanvasState.laser.active;

  const laserX =
    typeof input.laser?.x === 'number' && Number.isFinite(input.laser.x)
      ? Math.max(0, Math.min(1600, input.laser.x))
      : serverCanvasState.laser.x;

  const laserY =
    typeof input.laser?.y === 'number' && Number.isFinite(input.laser.y)
      ? Math.max(0, Math.min(2800, input.laser.y))
      : serverCanvasState.laser.y;

  return {
    elements,
    viewport: {
      focusX,
      focusY,
      syncActive,
    },
    laser: {
      active: laserActive,
      x: laserX,
      y: laserY,
    },
    updatedAt: Date.now(),
  };
}

async function startServer() {
  const app = express();
  app.use(express.json());

  app.post('/api/auth/login', (req, res) => {
    const password =
      typeof req.body?.password === 'string' ? req.body.password.trim() : '';

    if (password === PRESENTER_PASSWORD) {
      const token = crypto.randomBytes(24).toString('hex');
      activeTokens.add(token);
      res.json({ token });
      return;
    }

    res.status(401).json({
      error: 'كلمة المرور غير صحيحة.',
    });
  });

  app.get('/api/state', (_req, res) => {
    res.json(serverCanvasState);
  });

  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws/presentation' });

  const broadcastState = (exclude?: WebSocket) => {
    const message = JSON.stringify({
      type: 'state:sync',
      payload: serverCanvasState,
    });
    wss.clients.forEach((client) => {
      if (client !== exclude && client.readyState === WebSocket.OPEN) {
        client.send(message);
      }
    });
  };

  wss.on('connection', (ws) => {
    ws.send(
      JSON.stringify({
        type: 'state:sync',
        payload: serverCanvasState,
      })
    );

    ws.on('message', (raw) => {
      try {
        const parsed = JSON.parse(raw.toString()) as {
          type?: string;
          token?: string;
          payload?: Partial<CanvasState>;
        };

        if (parsed.type === 'state:update' && parsed.payload) {
          if (!parsed.token || !activeTokens.has(parsed.token)) {
            ws.send(
              JSON.stringify({
                type: 'error',
                message: 'غير مصرح بالتعديل.',
              })
            );
            return;
          }
          serverCanvasState = sanitizeState(parsed.payload);
          broadcastState(ws);
        }
      } catch {
        // Ignore malformed frames
      }
    });
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(
      `Canvas sync server running on http://0.0.0.0:${PORT} (${isProd ? 'production' : 'development'})`
    );
  });
}

startServer();

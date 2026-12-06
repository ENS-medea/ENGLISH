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
  type: 'text' | 'icon' | 'shape' | 'image';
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
  imageUrl?: string;
  imageFit?: 'cover' | 'contain';
  imageShape?: string;
  imageBorderColor?: string;
  imageBorderWidth?: number;
  imageShadow?: boolean;
  rotation?: number;
  color: string;
  bgColor?: string;
  borderColor?: string;
  opacity?: number;
  zIndex: number;
  locked?: boolean;
}

interface ProjectSlide {
  id: string;
  imageUrl: string;
  selected: boolean;
  fit: 'cover' | 'contain';
  elements: CanvasElement[];
}

interface CanvasPage {
  id: string;
  title: string;
  transition: string;
  elements: CanvasElement[];
  slides: ProjectSlide[];
  currentSlideIndex: number;
  bodyText?: string;
  bodyFontSize?: number;
  bodyColor?: string;
  bodyAlign?: 'right' | 'center' | 'left';
  bodyBold?: boolean;
  bodyLocked?: boolean;
}

interface CanvasState {
  pages: CanvasPage[];
  currentPageIndex: number;
  viewport: {
    scrollRatio: number;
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
  pages: [
    {
      id: 'page_1',
      title: 'مشروع 1',
      transition: 'fade',
      elements: [],
      slides: [],
      currentSlideIndex: 0,
    },
  ],
  currentPageIndex: 0,
  viewport: {
    scrollRatio: 0,
    syncActive: false,
  },
  laser: {
    active: false,
    x: 50,
    y: 300,
  },
  updatedAt: Date.now(),
};

const activeTokens = new Set<string>();

function sanitizeElement(raw: unknown): CanvasElement | null {
  if (!raw || typeof raw !== 'object') return null;
  const el = raw as Partial<CanvasElement>;
  if (
    typeof el.id !== 'string' ||
    (el.type !== 'text' &&
      el.type !== 'icon' &&
      el.type !== 'shape' &&
      el.type !== 'image')
  ) {
    return null;
  }

  return {
    id: el.id.slice(0, 64),
    type: el.type,
    x:
      typeof el.x === 'number' && Number.isFinite(el.x)
        ? Math.max(4, Math.min(96, el.x))
        : 50,
    y:
      typeof el.y === 'number' && Number.isFinite(el.y)
        ? Math.max(0, Math.min(2140, el.y))
        : 200,
    width:
      typeof el.width === 'number' && Number.isFinite(el.width)
        ? Math.max(24, Math.min(1280, el.width))
        : 200,
    height:
      typeof el.height === 'number' && Number.isFinite(el.height)
        ? Math.max(12, Math.min(1280, el.height))
        : 80,
    text: typeof el.text === 'string' ? el.text.slice(0, 2000) : undefined,
    fontSize:
      typeof el.fontSize === 'number' && Number.isFinite(el.fontSize)
        ? Math.max(12, Math.min(180, el.fontSize))
        : undefined,
    fontWeight:
      el.fontWeight === 'bold'
        ? 'bold'
        : el.fontWeight === 'normal'
          ? 'normal'
          : undefined,
    textAlign:
      el.textAlign === 'left' ||
      el.textAlign === 'center' ||
      el.textAlign === 'right'
        ? el.textAlign
        : undefined,
    iconName:
      typeof el.iconName === 'string' ? el.iconName.slice(0, 48) : undefined,
    shapeVariant:
      typeof el.shapeVariant === 'string'
        ? el.shapeVariant.slice(0, 48)
        : undefined,
    imageUrl:
      typeof el.imageUrl === 'string' ? el.imageUrl.slice(0, 300000) : undefined,
    imageFit:
      el.imageFit === 'contain' || el.imageFit === 'cover'
        ? el.imageFit
        : undefined,
    imageShape:
      typeof el.imageShape === 'string'
        ? el.imageShape.slice(0, 32)
        : undefined,
    imageBorderColor:
      typeof el.imageBorderColor === 'string'
        ? el.imageBorderColor.slice(0, 32)
        : undefined,
    imageBorderWidth:
      typeof el.imageBorderWidth === 'number' &&
      Number.isFinite(el.imageBorderWidth)
        ? Math.max(0, Math.min(16, el.imageBorderWidth))
        : undefined,
    imageShadow:
      typeof el.imageShadow === 'boolean' ? el.imageShadow : undefined,
    rotation:
      typeof el.rotation === 'number' && Number.isFinite(el.rotation)
        ? Math.max(-180, Math.min(180, el.rotation))
        : undefined,
    color: typeof el.color === 'string' ? el.color.slice(0, 32) : '#1C1917',
    bgColor:
      typeof el.bgColor === 'string' ? el.bgColor.slice(0, 32) : undefined,
    borderColor:
      typeof el.borderColor === 'string'
        ? el.borderColor.slice(0, 32)
        : undefined,
    opacity:
      typeof el.opacity === 'number' && Number.isFinite(el.opacity)
        ? Math.max(0.1, Math.min(1, el.opacity))
        : 1,
    zIndex:
      typeof el.zIndex === 'number' && Number.isFinite(el.zIndex)
        ? Math.max(1, Math.min(10000, Math.round(el.zIndex)))
        : 1,
    locked: typeof el.locked === 'boolean' ? el.locked : undefined,
  };
}

function sanitizeSlide(raw: unknown, idx: number): ProjectSlide | null {
  if (!raw || typeof raw !== 'object') return null;
  const s = raw as Partial<ProjectSlide>;
  if (typeof s.imageUrl !== 'string' || !s.imageUrl.trim()) return null;
  const elements = Array.isArray(s.elements)
    ? s.elements
        .slice(0, 150)
        .map(sanitizeElement)
        .filter((item): item is CanvasElement => item !== null)
    : [];

  return {
    id: typeof s.id === 'string' && s.id ? s.id.slice(0, 64) : `slide_${idx}`,
    imageUrl: s.imageUrl.slice(0, 300000),
    selected: s.selected !== false,
    fit: s.fit === 'cover' ? 'cover' : 'contain',
    elements,
  };
}

function sanitizePage(raw: unknown, idx: number): CanvasPage | null {
  if (!raw || typeof raw !== 'object') return null;
  const p = raw as Partial<CanvasPage>;
  if (typeof p.id !== 'string') return null;
  const validTransitions = [
    'fade',
    'slide-up',
    'slide-left',
    'slide-right',
    'zoom',
    'flip',
    'none',
  ];
  const transition =
    typeof p.transition === 'string' && validTransitions.includes(p.transition)
      ? p.transition
      : 'fade';
  const elements = Array.isArray(p.elements)
    ? p.elements
        .slice(0, 150)
        .map(sanitizeElement)
        .filter((item): item is CanvasElement => item !== null)
    : [];
  const slides = Array.isArray(p.slides)
    ? p.slides
        .slice(0, 120)
        .map((s, sIdx) => sanitizeSlide(s, sIdx))
        .filter((item): item is ProjectSlide => item !== null)
    : [];
  const currentSlideIndex =
    slides.length > 0 &&
    typeof p.currentSlideIndex === 'number' &&
    Number.isFinite(p.currentSlideIndex)
      ? Math.max(0, Math.min(slides.length - 1, Math.round(p.currentSlideIndex)))
      : 0;

  return {
    id: p.id.slice(0, 64),
    title:
      typeof p.title === 'string' && p.title.trim()
        ? p.title.slice(0, 48)
        : `مشروع ${idx + 1}`,
    transition,
    elements,
    slides,
    currentSlideIndex,
    bodyText: typeof p.bodyText === 'string' ? p.bodyText.slice(0, 12000) : '',
    bodyFontSize:
      typeof p.bodyFontSize === 'number' && Number.isFinite(p.bodyFontSize)
        ? Math.max(16, Math.min(96, Math.round(p.bodyFontSize)))
        : 32,
    bodyColor: typeof p.bodyColor === 'string' ? p.bodyColor.slice(0, 32) : '#1C1917',
    bodyAlign:
      p.bodyAlign === 'center' || p.bodyAlign === 'left'
        ? p.bodyAlign
        : 'right',
    bodyBold: typeof p.bodyBold === 'boolean' ? p.bodyBold : false,
    bodyLocked: typeof p.bodyLocked === 'boolean' ? p.bodyLocked : false,
  };
}

function sanitizeState(input: Partial<CanvasState>): CanvasState {
  const rawPages = Array.isArray(input.pages)
    ? input.pages
        .slice(0, 40)
        .map((p, idx) => sanitizePage(p, idx))
        .filter((p): p is CanvasPage => p !== null)
    : serverCanvasState.pages;

  const pages =
    rawPages.length > 0
      ? rawPages
      : [
          {
            id: 'page_1',
            title: 'مشروع 1',
            transition: 'fade',
            elements: [],
            slides: [],
            currentSlideIndex: 0,
          },
        ];

  const currentPageIndex =
    typeof input.currentPageIndex === 'number' &&
    Number.isFinite(input.currentPageIndex)
      ? Math.max(0, Math.min(pages.length - 1, Math.round(input.currentPageIndex)))
      : Math.max(0, Math.min(pages.length - 1, serverCanvasState.currentPageIndex));

  const scrollRatio =
    typeof input.viewport?.scrollRatio === 'number' &&
    Number.isFinite(input.viewport.scrollRatio)
      ? Math.max(0, Math.min(1, input.viewport.scrollRatio))
      : serverCanvasState.viewport.scrollRatio;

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
      ? Math.max(0, Math.min(100, input.laser.x))
      : serverCanvasState.laser.x;

  const laserY =
    typeof input.laser?.y === 'number' && Number.isFinite(input.laser.y)
      ? Math.max(0, Math.min(2600, input.laser.y))
      : serverCanvasState.laser.y;

  return {
    pages,
    currentPageIndex,
    viewport: {
      scrollRatio,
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
  app.use(express.json({ limit: '32mb' }));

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

  app.post('/api/upload-image', async (req, res) => {
    const serverKey = (
      process.env.IMGBB_API_KEY ||
      process.env.VITE_IMGBB_API_KEY ||
      ''
    ).trim();
    if (!serverKey || serverKey === 'YOUR_IMGBB_API_KEY') {
      res.status(400).json({
        code: 'missing_key',
        error: 'IMGBB_API_KEY not configured on server.',
      });
      return;
    }
    const image = typeof req.body?.image === 'string' ? req.body.image : '';
    const name = typeof req.body?.name === 'string' ? req.body.name : 'slide_image';
    if (!image) {
      res.status(400).json({ error: 'Missing image payload.' });
      return;
    }

    try {
      const formData = new FormData();
      formData.append('image', image);
      formData.append('name', name);

      const upstream = await fetch(
        `https://api.imgbb.com/1/upload?key=${encodeURIComponent(serverKey)}`,
        {
          method: 'POST',
          body: formData,
        }
      );
      const json = (await upstream.json()) as {
        success?: boolean;
        data?: { url?: string; display_url?: string; delete_url?: string };
        error?: { message?: string };
      };
      if (!upstream.ok || !json.success || !json.data) {
        res.status(502).json({
          code: 'imgbb_error',
          error: json.error?.message || 'ImgBB upload failed.',
        });
        return;
      }
      res.json({
        url: json.data.display_url || json.data.url,
        deleteUrl: json.data.delete_url,
      });
    } catch {
      res.status(502).json({
        code: 'network_error',
        error: 'Failed to connect to ImgBB.',
      });
    }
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

  const broadcastSignal = (
    signal: Record<string, unknown>,
    exclude?: WebSocket
  ) => {
    const message = JSON.stringify({
      type: 'signal:sync',
      payload: signal,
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
          payload?: Record<string, unknown>;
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
          serverCanvasState = sanitizeState(
            parsed.payload as Partial<CanvasState>
          );
          broadcastState(ws);
        } else if (parsed.type === 'signal:update' && parsed.payload) {
          if (!parsed.token || !activeTokens.has(parsed.token)) {
            return;
          }
          const sig = parsed.payload as {
            currentPageIndex?: number;
            slideIndices?: Record<string, number>;
            viewport?: { scrollRatio?: number; syncActive?: boolean };
            laser?: { active?: boolean; x?: number; y?: number };
            updatedAt?: number;
          };

          if (
            typeof sig.currentPageIndex === 'number' &&
            Number.isFinite(sig.currentPageIndex)
          ) {
            serverCanvasState.currentPageIndex = Math.max(
              0,
              Math.min(
                serverCanvasState.pages.length - 1,
                Math.round(sig.currentPageIndex)
              )
            );
          }
          if (sig.slideIndices && typeof sig.slideIndices === 'object') {
            serverCanvasState.pages = serverCanvasState.pages.map((p) => {
              const reqIdx = sig.slideIndices?.[p.id];
              if (typeof reqIdx !== 'number' || !Number.isFinite(reqIdx)) {
                return p;
              }
              return {
                ...p,
                currentSlideIndex:
                  p.slides.length > 0
                    ? Math.max(
                        0,
                        Math.min(p.slides.length - 1, Math.round(reqIdx))
                      )
                    : 0,
              };
            });
          }
          if (sig.viewport) {
            serverCanvasState.viewport = {
              scrollRatio:
                typeof sig.viewport.scrollRatio === 'number'
                  ? Math.max(0, Math.min(1, sig.viewport.scrollRatio))
                  : serverCanvasState.viewport.scrollRatio,
              syncActive:
                typeof sig.viewport.syncActive === 'boolean'
                  ? sig.viewport.syncActive
                  : serverCanvasState.viewport.syncActive,
            };
          }
          if (sig.laser) {
            serverCanvasState.laser = {
              active:
                typeof sig.laser.active === 'boolean'
                  ? sig.laser.active
                  : serverCanvasState.laser.active,
              x:
                typeof sig.laser.x === 'number'
                  ? Math.max(0, Math.min(100, sig.laser.x))
                  : serverCanvasState.laser.x,
              y:
                typeof sig.laser.y === 'number'
                  ? Math.max(0, Math.min(2600, sig.laser.y))
                  : serverCanvasState.laser.y,
            };
          }
          serverCanvasState.updatedAt = Date.now();
          broadcastSignal(parsed.payload, ws);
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

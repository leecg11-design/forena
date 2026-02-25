import express from "express";
import { createServer as createViteServer } from "vite";
import { WebSocketServer, WebSocket } from "ws";
import Database from "better-sqlite3";
import multer from "multer";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const db = new Database("announcements.db");

// Initialize database
db.exec(`
  CREATE TABLE IF NOT EXISTS announcements (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    imageUrl TEXT,
    isPopup INTEGER DEFAULT 0,
    createdAt DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`);

let wss: WebSocketServer;

function broadcast(message: any) {
  if (!wss) return;
  wss.clients.forEach((client) => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(JSON.stringify(message));
    }
  });
}

const app = express();
const PORT = 3000;

app.use(express.json());

// Setup storage for images
const uploadDir = path.join(__dirname, "uploads");
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir);
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    cb(null, Date.now() + "-" + file.originalname);
  },
});

const upload = multer({ storage });

app.use("/uploads", express.static(uploadDir));

// API Routes
app.get("/api/announcements", (req, res) => {
  const rows = db.prepare("SELECT * FROM announcements ORDER BY createdAt DESC").all();
  res.json(rows);
});

app.post("/api/announcements", upload.single("image"), (req, res) => {
  const { title, content, isPopup, password } = req.body;
  
  if (password !== "0070") {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const imageUrl = req.file ? `/uploads/${req.file.filename}` : null;
  const stmt = db.prepare("INSERT INTO announcements (title, content, imageUrl, isPopup) VALUES (?, ?, ?, ?)");
  const info = stmt.run(title, content, imageUrl, parseInt(isPopup) || 0);

  const newAnnouncement = {
    id: info.lastInsertRowid,
    title,
    content,
    imageUrl,
    isPopup: parseInt(isPopup) || 0,
    createdAt: new Date().toISOString()
  };

  // Broadcast to all connected clients
  broadcast({ type: "NEW_ANNOUNCEMENT", data: newAnnouncement });

  res.json(newAnnouncement);
});

app.put("/api/announcements/:id", upload.single("image"), (req, res) => {
  const { id } = req.params;
  const { title, content, isPopup, password } = req.body;

  if (password !== "0070") {
    return res.status(401).json({ error: "Unauthorized" });
  }

  let imageUrl = req.body.imageUrl;
  if (req.file) {
    imageUrl = `/uploads/${req.file.filename}`;
  }

  const stmt = db.prepare("UPDATE announcements SET title = ?, content = ?, imageUrl = ?, isPopup = ? WHERE id = ?");
  stmt.run(title, content, imageUrl, parseInt(isPopup) || 0, id);

  res.json({ success: true });
});

app.delete("/api/announcements/:id", (req, res) => {
  const { id } = req.params;
  const { password } = req.query;

  if (password !== "0070") {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const stmt = db.prepare("DELETE FROM announcements WHERE id = ?");
  stmt.run(id);

  res.json({ success: true });
});

// Vite middleware for development
async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.join(__dirname, "dist")));
    app.get("*", (req, res) => {
      res.sendFile(path.join(__dirname, "dist", "index.html"));
    });
  }

  const server = app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });

  // WebSocket Setup
  wss = new WebSocketServer({ server });

  wss.on("connection", (ws) => {
    console.log("Client connected");
  });
}

startServer();

import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import app from './app.js';

const port = Number(process.env.PORT || 3000);
const backendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const webRoot = path.join(backendRoot, '..', 'frontend', 'dist');

// Local/Render entry point: Express also serves the built frontend.
app.use(express.static(webRoot));
app.get('/admin', (_req, res) => res.sendFile(path.join(webRoot, 'admin.html')));
app.get('*', (_req, res) => res.sendFile(path.join(webRoot, 'index.html')));
app.listen(port, () => console.log(`Narendra Palace is running at http://localhost:${port}`));

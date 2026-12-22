// The first data file the page reads (core.ts): packed at build time from the
// generated files, so the pipeline keeps writing the ones it always has.
import type { APIRoute } from 'astro';
import { packCore } from '../../core';
import { loadDataset, loadModel, loadPrivate } from '../../data';

export const GET: APIRoute = () =>
  new Response(JSON.stringify(packCore(loadDataset(), loadModel(), loadPrivate())), { headers: { 'Content-Type': 'application/json' } });

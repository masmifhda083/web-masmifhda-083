import type { APIRoute } from 'astro';
import { getAllUsers } from '../../../lib/db';
import { getRuntimeEnv, jsonResponse } from '../../../lib/security';

export const GET: APIRoute = async ({ locals }) => {
  try {
    const result = await getAllUsers(getRuntimeEnv(locals));
    return jsonResponse({ success: true, data: result.data });
  } catch {
    return jsonResponse({ success: false, message: 'Terjadi kesalahan sistem' }, 500);
  }
};

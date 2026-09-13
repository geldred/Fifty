import api from "./lib/api.js";

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname === "/health" || pathname.startsWith("/api/"))
      return api.handleApi(request, env);
    return env.ASSETS.fetch(request);
  },
};

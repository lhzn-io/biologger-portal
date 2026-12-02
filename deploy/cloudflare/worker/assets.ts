/**
 * Built files under /assets/ are named by their content hash and cached for a year (_headers). A name the upload
 * does not hold must not be answered with the app's start page: static assets' single-page-application fallback
 * would send index.html under the one-year header, and a browser keeps it in place of the script it asked for
 * (seen on 2026-12-01, while a new build reached the edge before its files). So a missing asset is a 404 that no
 * one caches; the next load asks again.
 */
export function guardAsset(pathname: string, response: Response): Response {
  if (!pathname.startsWith("/assets/")) return response;
  const type = response.headers.get("content-type") ?? "";
  if (response.status === 404 || type.startsWith("text/html")) {
    return new Response("not found\n", {
      status: 404,
      headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" },
    });
  }
  return response;
}

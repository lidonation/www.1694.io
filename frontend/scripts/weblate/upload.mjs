export function apiPath(value, baseUrl) {
  const base = new URL(baseUrl);
  const url = new URL(value, base);
  if (
    url.origin !== base.origin ||
    !url.pathname.startsWith(base.pathname) ||
    url.username ||
    url.password
  )
    throw new Error('Weblate returned an unsafe API URL');
  return url.href.slice(base.href.length);
}
// Weblate throttles each user (5000 requests/hour by default) and a first upload
// links thousands of units, so a 429 waits for the window instead of failing.
const MAX_THROTTLE_WAIT_MS = 75 * 60 * 1000;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
export function retryDelay(headers) {
  const seconds = Number(
    headers.get('retry-after') ?? headers.get('x-ratelimit-reset'),
  );
  return Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : 60000;
}
export function client(
  baseUrl,
  token,
  { fetch: send = fetch, wait = sleep, maxWaitMs = MAX_THROTTLE_WAIT_MS } = {},
) {
  const base = new URL(baseUrl);
  if (
    base.protocol !== 'https:' ||
    !base.pathname.endsWith('/api/') ||
    base.username ||
    base.password ||
    base.search ||
    base.hash
  )
    throw new Error('WEBLATE_API_URL must be an HTTPS URL ending in /api/');
  if (!token || /[\r\n]/.test(token))
    throw new Error('WEBLATE_TOKEN is required');
  let waited = 0;
  return async (path, init = {}) => {
    const safePath = apiPath(path, base.href);
    const json = init.body && !(init.body instanceof FormData);
    for (;;) {
      const response = await send(new URL(safePath, base), {
        ...init,
        body: json ? JSON.stringify(init.body) : init.body,
        headers: {
          Authorization: `Token ${token}`,
          ...(json ? { 'Content-Type': 'application/json' } : {}),
        },
        redirect: 'error',
        signal: AbortSignal.timeout(60000),
      });
      const label = `Weblate ${init.method || 'GET'} ${safePath.split('?')[0]}`;
      if (response.status === 429) {
        const delay = retryDelay(response.headers);
        if (waited + delay > maxWaitMs)
          throw new Error(`${label} is still rate limited; rerun to converge`);
        waited += delay;
        console.log(`${label} rate limited; waiting ${delay / 1000}s`);
        await wait(delay);
        continue;
      }
      if (!response.ok) throw new Error(`${label} returned ${response.status}`);
      if (response.status === 204) return null;
      return response.json();
    }
  };
}
export async function list(request, path, baseUrl) {
  const result = [];
  const seen = new Set();
  while (path) {
    if (seen.has(path)) throw new Error('Weblate pagination loop');
    seen.add(path);
    const page = await request(path);
    if (!Array.isArray(page.results))
      throw new Error('Weblate pagination response is invalid');
    result.push(...page.results);
    path = page.next ? apiPath(page.next, baseUrl) : null;
  }
  return result;
}
const id = (value) => {
  if (!Number.isSafeInteger(value) || value <= 0)
    throw new Error('Invalid Weblate object ID');
  return value;
};
export async function syncScreenshots(
  screenshots,
  { request, translation, baseUrl, readImage },
) {
  const translationUrl = new URL(translation, baseUrl).href;
  const component = translation
    .replace(/^translations\//, 'components/')
    .replace(/en\/$/, '');
  const units = await list(
    request,
    `${translation}units/?page_size=1000`,
    baseUrl,
  );
  const existing = (
    await list(request, `${component}screenshots/?page_size=1000`, baseUrl)
  ).filter((image) => image.translation === translationUrl);
  const byKey = new Map();
  for (const unit of units) {
    if (byKey.has(unit.context))
      throw new Error(`Ambiguous Weblate context: ${unit.context}`);
    byKey.set(unit.context, id(unit.id));
  }
  const byName = new Map();
  for (const image of existing) {
    if (byName.has(image.name))
      throw new Error(`Duplicate Weblate screenshot name: ${image.name}`);
    id(image.id);
    byName.set(image.name, image);
  }
  // Preflight everything before the first remote mutation.
  const plan = [];
  const names = new Set();
  for (const screenshot of screenshots) {
    if (names.has(screenshot.name))
      throw new Error('Duplicate local screenshot name');
    names.add(screenshot.name);
    const wanted = new Set(
      screenshot.keys.map((key) => {
        if (!byKey.has(key))
          throw new Error(`Missing English Weblate context: ${key}`);
        return byKey.get(key);
      }),
    );
    const image = byName.get(screenshot.name);
    const current = new Set(
      (image?.units || []).map((url) => {
        const match = apiPath(url, baseUrl).match(/^units\/(\d+)\/$/);
        if (!match) throw new Error('Invalid Weblate unit URL');
        return id(Number(match[1]));
      }),
    );
    plan.push({
      screenshot,
      image,
      wanted,
      current,
      bytes: await readImage(screenshot.file),
    });
  }
  for (const { screenshot, wanted, current, bytes, image: previous } of plan) {
    const body = new FormData();
    body.set(
      'image',
      new Blob([bytes], { type: 'image/png' }),
      `${screenshot.name}.png`,
    );
    let image = previous;
    if (image) {
      await request(`screenshots/${image.id}/file/`, { method: 'POST', body });
    } else {
      body.set('name', screenshot.name);
      const [, project, component] = translation.split('/');
      body.set('project_slug', project);
      body.set('component_slug', component);
      body.set('language_code', 'en');
      image = await request('screenshots/', { method: 'POST', body });
      // Creation responds with a hyperlink even on versions omitting `id`.
      image.id ??= Number(
        apiPath(image.url, baseUrl).match(/^screenshots\/(\d+)\/$/)?.[1],
      );
      id(image.id);
    }
    for (const unit of wanted)
      if (!current.has(unit))
        await request(`units/${unit}/screenshots/`, {
          method: 'POST',
          body: { screenshot_id: image.id },
        });
    for (const unit of current)
      if (!wanted.has(unit))
        await request(`units/${unit}/screenshots/${image.id}/`, {
          method: 'DELETE',
        });
  }
  return {
    screenshots: plan.length,
    associations: plan.reduce((n, item) => n + item.wanted.size, 0),
  };
}

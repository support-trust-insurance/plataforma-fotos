// CRM simulado con la forma de la API de GoHighLevel, para probar el servidor sin red ni token.
// Se usa en las pruebas automáticas y en `npm run dev` (ver vite.config.js).
//
//   const mock = createMockGhl();        // dos subcuentas: franquicias 89 y 117
//   route(request, env, mock.fetch);   // mock.calls guarda todo lo recibido
//   createMockGhl({ failures: { '/medias/upload-file': { status: 500, times: 1 } } })
//
// Contactos que "ya existen": existente@example.com (o el teléfono 305 555 9999) en la 89, franquicia117@example.com
// en la 117 y ambas@example.com en las dos. Un ID que empieza por "en117" pertenece a la 117; los demás, a la 89.
const ACCOUNTS = { 'dev-token-89': 'dev-location-89', 'dev-token-117': 'dev-location-117' };
const EXISTING = {
  'dev-location-89': { 'existente@example.com': 'exist12345', '+13055559999': 'exist12345', 'ambas@example.com': 'ambas12345' },
  'dev-location-117': { 'franquicia117@example.com': 'exist11700', 'ambas@example.com': 'ambas11700' },
};

export function createMockGhl({ failures = {} } = {}) {
  const calls = [];
  const fieldValues = {}; // archivos que tiene cada campo de cada contacto ("contacto:campo" -> archivos)
  const remaining = Object.fromEntries(Object.entries(failures).map(([path, f]) => [path, { ...f }]));
  let mediaCount = 0;

  const reply = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });

  async function mockFetch(input, init = {}) {
    const url = new URL(input instanceof URL ? input.href : typeof input === 'string' ? input : input.url);
    const method = init.method ?? 'GET';
    const headers = new Headers(init.headers);
    const record = { method, path: url.pathname, query: Object.fromEntries(url.searchParams), headers: Object.fromEntries(headers) };
    // El cuerpo puede llegar como flujo (el Worker lo reenvía sin abrirlo): se lee aquí, como lo haría el CRM.
    let body = init.body;
    if (body && typeof body.getReader === 'function') {
      record.streamed = true;
      record.contentLength = headers.get('content-length');
      body = await new Response(body, { headers: { 'content-type': headers.get('content-type') ?? '' } }).formData();
    }
    if (body instanceof FormData) {
      record.form = [];
      for (const [key, value] of body.entries()) record.form.push({ key, ...(typeof value === 'string' ? { value } : { filename: value.name, size: value.size, type: value.type }) });
    } else if (typeof body === 'string' && body) {
      record.json = JSON.parse(body);
    }
    calls.push(record);

    const locationId = ACCOUNTS[headers.get('authorization')?.replace('Bearer ', '')];
    if (!locationId) return reply({ message: 'Unauthorized' }, 401);
    record.locationId = locationId;
    if (!headers.get('version')) return reply({ message: 'Version header missing' }, 400);

    const injected = remaining[url.pathname];
    if (injected && injected.times > 0) {
      injected.times -= 1;
      return reply({ message: 'injected failure' }, injected.status);
    }

    if (method === 'GET' && url.pathname === '/contacts/search/duplicate') {
      // Como el CRM real: 200 con el contacto si coincide el correo o el teléfono, y `contact: null` si no.
      const id = EXISTING[locationId][record.query.email] ?? EXISTING[locationId][record.query.number];
      return reply({ contact: id ? { id, locationId } : null });
    }
    if (method === 'GET' && url.pathname === `/locations/${locationId}/customFields`) {
      return reply({ customFields: [{ id: `devfield${locationId.split('-').pop()}`, name: 'Fotos', dataType: 'FILE_UPLOAD' }] });
    }
    if (method === 'POST' && url.pathname === '/contacts/upsert') {
      const { email } = record.json;
      return reply({ new: true, contact: { id: `mock${[...email].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7)}`, locationId, email } });
    }
    const contact = url.pathname.match(/^\/contacts\/([^/]+)(\/notes|\/tags)?$/);
    if (contact) {
      const [, id, sub] = contact;
      if (method === 'GET' && !sub) {
        const home = id.startsWith('en117') || id.endsWith('11700') ? 'dev-location-117' : 'dev-location-89';
        if (id.startsWith('missing') || (!id.startsWith('other') && !id.startsWith('mock') && home !== locationId)) return reply({ message: 'Not found' }, 404);
        return reply({ contact: { id, locationId: id.startsWith('other') ? 'another-location' : locationId } });
      }
      if (method === 'POST' && sub === '/notes') return reply({ note: { id: `note${calls.length}`, body: record.json.body } }, 201);
      if (method === 'POST' && sub === '/tags') return reply({ tags: record.json.tags });
      if (method === 'DELETE' && !sub) return reply({ succeded: true });
    }
    if (method === 'POST' && url.pathname === '/medias/upload-file') {
      const file = record.form.find((entry) => entry.key === 'file');
      mediaCount += 1;
      return reply({ fileId: `file${mediaCount}`, url: `https://storage.googleapis.com/mock-bucket/${file?.filename ?? `file${mediaCount}.jpg`}` });
    }
    if (method === 'POST' && url.pathname === '/forms/upload-custom-files') {
      // Igual que el CRM real: cada subida REEMPLAZA los archivos del campo (no los suma) y la respuesta
      // devuelve el valor del campo: { uuid: { meta: { originalname }, url } }.
      const files = {};
      let fieldId;
      for (const [key, value] of body.entries()) {
        const [id, uuid] = key.split('_');
        fieldId = id;
        files[uuid] = { meta: { fieldname: id, originalname: value.name, mimetype: value.type, size: value.size, uuid }, url: `https://services.leadconnectorhq.com/contacts/file/download?id=mock-${uuid}` };
      }
      fieldValues[`${record.query.contactId}:${fieldId}`] = files;
      return reply({ succeeded: true, contact: { id: record.query.contactId, customFields: [{ id: fieldId, value: files }] } }, 201);
    }
    return reply({ message: `No mock for ${method} ${url.pathname}` }, 404);
  }

  return { fetch: mockFetch, calls, fieldValues };
}

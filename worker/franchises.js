// Franquicias: cada una es una subcuenta distinta del CRM, con su propio token, ID y campo «Fotos».
// Sus variables llevan el número de la franquicia al final, p. ej. GHL_TOKEN_89 y GHL_TOKEN_117.
export const FRANCHISES = ['89', '117'];

// Donde se crea el contacto cuando la persona no existe en ninguna subcuenta.
export const DEFAULT_FRANCHISE = '89';

export const FRANCHISE_VARS = ['GHL_TOKEN', 'GHL_LOCATION_ID', 'GHL_PHOTOS_FIELD_ID'];

export const franchiseConfig = (env, id) => ({
  id,
  token: env[`GHL_TOKEN_${id}`],
  locationId: env[`GHL_LOCATION_ID_${id}`],
  photosFieldId: env[`GHL_PHOTOS_FIELD_ID_${id}`],
});

// Nombres (nunca valores) de las variables que faltan.
export const missingVars = (env) => FRANCHISES.flatMap((id) => FRANCHISE_VARS.map((name) => `${name}_${id}`)).filter((name) => !env[name]);

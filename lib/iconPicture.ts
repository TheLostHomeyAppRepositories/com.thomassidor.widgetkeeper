/*
 * A picture of the user's own as an icon (a dashboard's, the web dashboards' own, a Widget Builder component's or
 * rule's): the small data URL the web dashboards page makes of an uploaded file (`pictureIcon()` in
 * settings/dashboard-icons.js), never an SVG, which could hold a script.
 */
const ICON_PICTURE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
/** The longest one kept, in characters. */
export const MAX_ICON_PICTURE = 16000;

export const isIconPicture = (value: unknown): value is string => typeof value === 'string' && value.length <= MAX_ICON_PICTURE && ICON_PICTURE.test(value);

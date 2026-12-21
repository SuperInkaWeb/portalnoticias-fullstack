import type { IconoSocial } from "./modelos";

export function IconoRed({ icono }: { icono?: IconoSocial }) {
  if (!icono || icono === "generico") return null;
  const marca = {
    facebook: <path d="M24 12a12 12 0 1 0-13.875 11.854v-8.387h-3.05V12h3.05V9.36c0-3.007 1.792-4.667 4.531-4.667 1.313 0 2.686.234 2.686.234V7.88H15.83c-1.49 0-1.955.925-1.955 1.874V12h3.328l-.532 3.467h-2.796v8.387A12 12 0 0 0 24 12Z" />,
    instagram: <g fill="none" stroke="currentColor" strokeWidth="2"><rect x="2.5" y="2.5" width="19" height="19" rx="5.5" /><circle cx="12" cy="12" r="4.5" /><circle cx="17.5" cy="6.5" r="1.2" fill="currentColor" stroke="none" /></g>,
    tiktok: <path d="M16.6 0c.2 2.4 1.7 4.1 3.7 4.8.6.2 1.1.3 1.7.3v4a9 9 0 0 1-5.4-1.8v9.1a7.6 7.6 0 1 1-8.4-7.5v4a3.6 3.6 0 1 0 4.4 3.5V0Z" />,
    x: <path d="M18.9 2H22l-6.8 7.8L23.2 22H17l-4.8-7.3L5.8 22H2.6l8.1-9.3L1 2h6.4l4.3 6.5L18.9 2Zm-1 18h1.8L6.4 4H4.5L17.9 20Z" />,
    youtube: <path fillRule="evenodd" d="M23.5 6.3a3 3 0 0 0-2.1-2.1C19.5 3.7 12 3.7 12 3.7s-7.5 0-9.4.5A3 3 0 0 0 .5 6.3 31 31 0 0 0 0 12a31 31 0 0 0 .5 5.7 3 3 0 0 0 2.1 2.1c1.9.5 9.4.5 9.4.5s7.5 0 9.4-.5a3 3 0 0 0 2.1-2.1A31 31 0 0 0 24 12a31 31 0 0 0-.5-5.7ZM9.6 15.6l6.3-3.6-6.3-3.6v7.2Z" />,
    linkedin: <path fillRule="evenodd" d="M2 0h20a2 2 0 0 1 2 2v20a2 2 0 0 1-2 2H2a2 2 0 0 1-2-2V2a2 2 0 0 1 2-2Zm5.2 9H3.8v11h3.4V9ZM5.5 3.5a2 2 0 1 0 0 4 2 2 0 0 0 0-4ZM20.2 13.2c0-3.4-1.8-4.7-4.2-4.7-1.9 0-2.8 1-3.3 1.8V9H9.4v11h3.3v-6c0-1.5.3-2.8 2.1-2.8 1.8 0 2 1.5 2 2.9V20h3.4v-6.8Z" />,
  };
  return <svg aria-hidden="true" focusable="false" width="22" height="22" viewBox="0 0 24 24" fill="currentColor">{marca[icono]}</svg>;
}

// Tabler Icons (outline) · github.com/tabler/tabler-icons · MIT, see Tabler-LICENSE.txt.
// Arrays contain local SVG path data only. No network requests or HTML parsing.
const PATHS = {
  home:["M5 12l-2 0l9 -9l9 9l-2 0","M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2 -2v-7","M9 21v-6a2 2 0 0 1 2 -2h2a2 2 0 0 1 2 2v6"],
  telescope:["M6 21l6 -5l6 5","M12 13v8","M3.294 13.678l.166 .281c.52 .88 1.624 1.265 2.605 .91l14.242 -5.165a1.023 1.023 0 0 0 .565 -1.456l-2.62 -4.705a1.087 1.087 0 0 0 -1.447 -.42l-.056 .032l-12.694 7.618c-1.02 .613 -1.357 1.897 -.76 2.905z","M14 5l3 5.5"],
  compass:["M8 16l2 -6l6 -2l-2 6l-6 2","M12 12m-9 0a9 9 0 1 0 18 0a9 9 0 1 0 -18 0"],
  "shopping-bag":["M6.331 8h11.339a2 2 0 0 1 1.977 2.304l-1.255 8.152a3 3 0 0 1 -2.966 2.544h-6.852a3 3 0 0 1 -2.965 -2.544l-1.255 -8.152a2 2 0 0 1 1.977 -2.304z","M9 11v-5a3 3 0 0 1 6 0v5"],
  "puzzle":["M4 7h3a1 1 0 0 0 1 -1v-1a2 2 0 0 1 4 0v1a1 1 0 0 0 1 1h3a1 1 0 0 1 1 1v3a1 1 0 0 0 1 1h1a2 2 0 0 1 0 4h-1a1 1 0 0 0 -1 1v3a1 1 0 0 1 -1 1h-3a1 1 0 0 1 -1 -1v-1a2 2 0 0 0 -4 0v1a1 1 0 0 1 -1 1h-3a1 1 0 0 1 -1 -1v-3a1 1 0 0 1 1 -1h1a2 2 0 0 0 0 -4h-1a1 1 0 0 1 -1 -1v-3a1 1 0 0 1 1 -1"],
  "map-2":["M12 18.5l-3 -1.5l-6 3v-13l6 -3l6 3l6 -3v7.5","M9 4v13","M15 7v5.5","M21.121 20.121a3 3 0 1 0 -4.242 0c.418 .419 1.125 1.045 2.121 1.879c1.051 -.89 1.759 -1.516 2.121 -1.879z","M19 18v.01"],
  "calendar-event":["M4 5m0 2a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2z","M16 3l0 4","M8 3l0 4","M4 11l16 0","M8 15h2v2h-2z"],
  "building-monument":["M8 18l2 -13l2 -2l2 2l2 13","M5 21v-3h14v3","M3 21l18 0"],
  hammer:["M11.414 10l-7.383 7.418a2.091 2.091 0 0 0 0 2.967a2.11 2.11 0 0 0 2.976 0l7.407 -7.385","M18.121 15.293l2.586 -2.586a1 1 0 0 0 0 -1.414l-7.586 -7.586a1 1 0 0 0 -1.414 0l-2.586 2.586a1 1 0 0 0 0 1.414l7.586 7.586a1 1 0 0 0 1.414 0z"],
  bed:["M7 9m-2 0a2 2 0 1 0 4 0a2 2 0 1 0 -4 0","M22 17v-3h-20","M2 8v9","M12 14h10v-2a3 3 0 0 0 -3 -3h-7v5z"],
  "tools-kitchen-2":["M19 3v12h-5c-.023 -3.681 .184 -7.406 5 -12zm0 12v6h-1v-3m-10 -14v17m-3 -17v3a3 3 0 1 0 6 0v-3"],
  "map-pin":["M9 11a3 3 0 1 0 6 0a3 3 0 0 0 -6 0","M17.657 16.657l-4.243 4.243a2 2 0 0 1 -2.827 0l-4.244 -4.243a8 8 0 1 1 11.314 0z"],
  "building-bank":["M3 21l18 0","M3 10l18 0","M5 6l7 -3l7 3","M4 10l0 11","M20 10l0 11","M8 14l0 3","M12 14l0 3","M16 14l0 3"],
  "building-community":["M8 9l5 5v7h-5v-4m0 4h-5v-7l5 -5m1 1v-6a1 1 0 0 1 1 -1h10a1 1 0 0 1 1 1v17h-8","M13 7l0 .01","M17 7l0 .01","M17 11l0 .01","M17 15l0 .01"],
  award:["M12 9m-6 0a6 6 0 1 0 12 0a6 6 0 1 0 -12 0","M12 15l3.4 5.89l1.598 -3.233l3.598 .232l-3.4 -5.889","M6.802 12l-3.4 5.89l3.598 -.233l1.598 3.232l3.4 -5.889"],
  "building-store":["M3 21l18 0","M3 7v1a3 3 0 0 0 6 0v-1m0 1a3 3 0 0 0 6 0v-1m0 1a3 3 0 0 0 6 0v-1h-18l2 -4h14l2 4","M5 21l0 -10.15","M19 21l0 -10.15","M9 21v-4a2 2 0 0 1 2 -2h2a2 2 0 0 1 2 2v4"],
  // 팽이. Tabler에 없어 같은 선 굵기로 직접 그렸다.
  "spinning-top":["M12 2.5v4","M4 9.5a8 3 0 1 0 16 0a8 3 0 1 0 -16 0","M4 9.5c0 4 5 6 8 12c3 -6 8 -8 8 -12"],
  confetti:["M4 5h2","M5 4v2","M11.5 4l-.5 2","M18 5h2","M19 4v2","M15 9l-1 1","M18 13l2 -.5","M18 19h2","M19 18v2","M14 16.518l-6.518 -6.518l-4.39 9.58a1 1 0 0 0 1.329 1.329l9.579 -4.39z"],
  palette:["M12 21a9 9 0 0 1 0 -18c4.97 0 9 3.582 9 8c0 1.06 -.474 2.078 -1.318 2.828c-.844 .75 -1.989 1.172 -3.182 1.172h-2.5a2 2 0 0 0 -1 3.75a1.3 1.3 0 0 1 -1 2.25"],
  "glass-full":["M8 21l8 0","M12 15l0 6","M17 3l1 7c0 3.012 -2.686 5 -6 5s-6 -1.988 -6 -5l1 -7h10z"],
  "home-heart":["M21 12l-9 -9l-9 9h2v7a2 2 0 0 0 2 2h6","M9 21v-6a2 2 0 0 1 2 -2h2","M19 21.5l2.5 -2.5a1.7 1.7 0 0 0 -2.4 -2.4l-.1 .1l-.1 -.1a1.7 1.7 0 0 0 -2.4 2.4z"],
  "bowl-chopsticks":["M4 11h16a1 1 0 0 1 1 1v.5c0 1.5 -2.517 5.573 -4 6.5v1a1 1 0 0 1 -1 1h-8a1 1 0 0 1 -1 -1v-1c-1.687 -1.054 -4 -5 -4 -6.5v-.5a1 1 0 0 1 1 -1z","M19 7l-14 1","M19 2l-14 3"],
  coffee:["M3 14c.8 .6 2 1 3.5 1c1.4 0 2.7 -.4 3.5 -1c.8 -.6 2 -1 3.5 -1c1.4 0 2.7 .4 3.5 1","M3 10h14v5a6 6 0 0 1 -6 6h-2a6 6 0 0 1 -6 -6v-5z","M16.7 16.7a3 3 0 1 0 .3 -5.5"],
  search:["M10 10m-7 0a7 7 0 1 0 14 0a7 7 0 1 0 -14 0","M21 21l-6 -6"],
  heart:["M19.5 12.572l-7.5 7.428l-7.5 -7.428a5 5 0 1 1 7.5 -6.566a5 5 0 1 1 7.5 6.572"],
  history:["M12 8l0 4l2 2","M3.05 11a9 9 0 1 1 .5 4m-.5 5v-5h5"],
  "message-chatbot":["M18 4a3 3 0 0 1 3 3v8a3 3 0 0 1 -3 3h-5l-5 3v-3h-2a3 3 0 0 1 -3 -3v-8a3 3 0 0 1 3 -3h12z","M9.5 9h.01","M14.5 9h.01","M9.5 13a3.5 3.5 0 0 0 5 0"],
  "current-location":["M12 12m-3 0a3 3 0 1 0 6 0a3 3 0 1 0 -6 0","M12 12m-8 0a8 8 0 1 0 16 0a8 8 0 1 0 -16 0","M12 2l0 2","M12 20l0 2","M20 12l2 0","M2 12l2 0"],
  check:["M5 12l5 5l10 -10"],
  lock:["M6 11h12v9H6z","M9 11V8a3 3 0 0 1 6 0v3"],
  x:["M18 6l-12 12M6 6l12 12"],
  "alert-triangle":["M12 9v4","M10.363 3.591l-8.106 13.534a1.914 1.914 0 0 0 1.636 2.871h16.214a1.914 1.914 0 0 0 1.636 -2.87l-8.106 -13.536a1.914 1.914 0 0 0 -3.274 0z","M12 16h.01"],
  "arrow-up":["M12 5l0 14","M18 11l-6 -6","M6 11l6 -6"],
  "temple-keep":["M12 2v3M3 10l9-5 9 5H3ZM7 10v3m10-3v3M3 16l4-3h10l4 3H3Zm3 0v5h12v-5m-8 5v-4h4v4"],
  "trash":["M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6m4-6v6"],
  "device-floppy":["M4 3h13l4 4v13H3V4zM8 3v6h8V3M7 20v-7h10v7"],
  "folder-open":["M3 19V5h7l2 2h8v3M3 19l3-8h16l-3 8z"],
  "leaf":["M4 20 15 9M6 18C1 7 12 4 20 4c0 9-2 18-14 14Z"],
  "menu":["M4 6h16M4 12h16M4 18h16"],
  "moon":["M21 13a9 9 0 1 1-10-10 7 7 0 0 0 10 10Z"],
  "down":["M12 3v17m-6-6 6 6 6-6"],
  "bottle":["M9 3h6v6l3 4v8H6v-8l3-4Zm0 0v4h6"],
  "music":["M10 18V5l11-2v13M10 18c0 4-7 4-7 0s7-4 7 0Zm11-2c0 4-7 4-7 0s7-4 7 0Z"],
  "user":["M12 4a4 4 0 1 0 0 8a4 4 0 1 0 0 -8", "M4 21v-2a8 8 0 0 1 16 0v2"],
};
const aliases={chat:"message-chatbot",calendar:"calendar-event",bag:"shopping-bag",map:"map-2",clock:"history",food:"tools-kitchen-2",pin:"map-pin"};
export function icon(name,size=18,className=""){
  const key=Object.hasOwn(aliases,name)?aliases[name]:name;
  if(!Object.hasOwn(PATHS,key))return null;
  return React.createElement("svg",{
    className:("ico ti-icon "+className).trim(),width:size,height:size,
    viewBox:"0 0 24 24",stroke:"currentColor",fill:"none",strokeWidth:1.75,
    strokeLinecap:"round",strokeLinejoin:"round","aria-hidden":true,"data-icon":key,
  },PATHS[key].map((d,i)=>React.createElement("path",{key:i,d})));
}
export const trashPath=PATHS.trash[0];

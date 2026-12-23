export const THEME_KEY = "vaad-theme";

/** Before the first paint, so a chosen look does not flash the other one. */
export const THEME_BOOT = `try{var t=localStorage.getItem("${THEME_KEY}");if(t==="light"||t==="dark")document.documentElement.dataset.vaadTheme=t}catch(e){}`;

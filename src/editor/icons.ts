/** The editor's icon set: the viewer's, plus the editing and file commands. */
import { ICONS as VIEW_ICONS } from '../viewer/ui';

export const EDITOR_ICONS: Record<string, string> = {
  ...VIEW_ICONS,
  new: 'M6 3h8l4 4v14H6zM14 3v4h4',
  open: 'M3 19V6h6l2 2h10v3M3 19l3-8h16l-3 8z',
  save: 'M5 3h11l3 3v15H5zM8 3v5h7V3M8 21v-7h8v7',
  saveas: 'M5 3h11l3 3v6M8 3v5h7V3M5 3v18h7M15 21l1-3 5-5 2 2-5 5z',
  export: 'M12 15V3M7 8l5-5 5 5M4 15v6h16v-6',
  undo: 'M9 7L4 12l5 5M4 12h11a5 5 0 0 1 5 5v1',
  redo: 'M15 7l5 5-5 5M20 12H9a5 5 0 0 0-5 5v1',
  flag: 'M6 21V4M6 4h11l-2 4 2 4H6',
  help: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .9-1 1.7M12 17v.01',
  plus: 'M12 5v14M5 12h14',
  folder: 'M3 19V6h6l2 2h10v11zM12 11v5M9.5 13.5h5',
  diamond: 'M12 4l8 8-8 8-8-8z',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5',
  outdent: 'M4 5h16M12 12h8M12 19h8M4 19h2M8 9l-4 3 4 3',
  indent: 'M4 5h16M12 12h8M12 19h8M4 19h2M4 9l4 3-4 3',
  push: 'M3 7h7v4H3zM14 15h7v4h-7zM10 9h2a2 2 0 0 1 2 2v6l-2-2M14 17l2-2',
  cal: 'M4 6h16v15H4zM4 10h16M8 3v4M16 3v4',
  table: 'M4 5h16v14H4zM4 10h16M4 15h16M10 5v14',
  sheet: 'M4 4h16v16H4zM4 9h16M9 9v11M12 13h5M12 16.5h3',
  print: 'M7 9V3h10v6M7 17H4V9h16v8h-3M7 14h10v7H7z',
  back: 'M15 6l-6 6 6 6',
};

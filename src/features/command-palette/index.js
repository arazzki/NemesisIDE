import Palette from './Palette.jsx';

export default {
  id: 'command-palette',
  commands: [
    {
      id: 'palette.open',
      title: 'Tampilkan Semua Perintah',
      keybinding: 'ctrl+shift+p',
      run: (api) => api.events.emit('command-palette:open')
    }
  ],
  overlays: [Palette]
};

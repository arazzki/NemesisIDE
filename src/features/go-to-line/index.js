export default {
  id: 'go-to-line',
  commands: [
    {
      id: 'editor.gotoLine',
      title: 'Pergi ke Baris…',
      keybinding: 'ctrl+g',
      run: async (api) => {
        const editor = api.getEditor();
        if (!editor) return;
        editor.focus();
        const action = editor.getAction('editor.action.gotoLine');
        if (action) await action.run();
      },
    },
  ],
};

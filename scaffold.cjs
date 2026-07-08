const fs = require('fs');
const path = require('path');

const files = [
  'convex/_generated/placeholder.txt',
  'convex/ai.ts',
  'convex/auth.config.ts',
  'convex/improvements.ts',
  'convex/jobImport.ts',
  'convex/packs.ts',
  'convex/profile.ts',
  'convex/resumeParser.ts',
  'convex/schema.ts',
  'convex/test.setup.ts',
  'convex/users.ts',
  'public/.gitkeep',
  'src/components/providers/auth.tsx',
  'src/components/providers/convex.tsx',
  'src/components/providers/default.tsx',
  'src/components/providers/query-client.tsx',
  'src/components/providers/theme.tsx',
  'src/components/ui/accordion.tsx',
  'src/components/ui/alert-dialog.tsx',
  'src/components/ui/alert.tsx',
  'src/components/ui/aspect-ratio.tsx',
  'src/components/ui/avatar.tsx',
  'src/components/ui/badge.tsx',
  'src/components/ui/breadcrumb.tsx',
  'src/components/ui/button-group.tsx',
  'src/components/ui/button.tsx',
  'src/components/ui/calendar.tsx',
  'src/components/ui/card.tsx',
  'src/components/ui/carousel.tsx',
  'src/components/ui/chart.tsx',
  'src/components/ui/checkbox.tsx',
  'src/components/ui/collapsible.tsx',
  'src/components/ui/command.tsx',
  'src/components/ui/context-menu.tsx',
  'src/components/ui/dialog.tsx',
  'src/components/ui/drawer.tsx',
  'src/components/ui/dropdown-menu.tsx',
  'src/components/ui/empty-state.tsx',
  'src/components/ui/error-state.tsx',
  'src/components/ui/field.tsx',
  'src/components/ui/form.tsx',
  'src/components/ui/hover-card.tsx',
  'src/components/ui/input-group.tsx',
  'src/components/ui/input-otp.tsx',
  'src/components/ui/input.tsx',
  'src/components/ui/item.tsx',
  'src/components/ui/kbd.tsx',
  'src/components/ui/label.tsx',
  'src/components/ui/menubar.tsx',
  'src/components/ui/navigation-menu.tsx',
  'src/components/ui/pagination.tsx',
  'src/components/ui/popover.tsx',
  'src/components/ui/progress.tsx',
  'src/components/ui/radio-group.tsx',
  'src/components/ui/resizable.tsx',
  'src/components/ui/scroll-area.tsx',
  'src/components/ui/select.tsx',
  'src/components/ui/separator.tsx',
  'src/components/ui/sheet.tsx',
  'src/components/ui/sidebar.tsx',
  'src/components/ui/signin.tsx',
  'src/components/ui/skeleton.tsx',
  'src/components/ui/slider.tsx',
  'src/components/ui/sonner.tsx',
  'src/components/ui/spinner.tsx',
  'src/components/ui/switch.tsx',
  'src/components/ui/table.tsx',
  'src/components/ui/tabs.tsx',
  'src/components/ui/textarea.tsx',
  'src/components/ui/toggle-group.tsx',
  'src/components/ui/toggle.tsx',
  'src/components/ui/tooltip.tsx',
  'src/components/resume-uploader.tsx',
  'src/hooks/use-auth.ts',
  'src/hooks/use-debounce.ts',
  'src/hooks/use-mobile.ts',
  'src/lib/resume-export.ts',
  'src/lib/resume-extractor.ts',
  'src/lib/utils.ts',
  'src/pages/auth/Callback.tsx',
  'src/pages/layout/AppLayout.tsx',
  'src/pages/Dashboard.tsx',
  'src/pages/Index.tsx',
  'src/pages/NewPack.tsx',
  'src/pages/NotFound.tsx',
  'src/pages/PackView.tsx',
  'src/pages/Profile.tsx',
  'src/pages/Tracker.tsx',
  'src/App.tsx',
  'src/index.css',
  'src/main.tsx',
  'src/test.setup.ts',
  'src/vite-env.d.ts',
  '.gitignore',
  '.ignore',
  '.prettierignore',
  'components.json',
  'convex.json',
  'eslint.config.mjs',
  'index.html',
  'package.json',
  'pnpm-workspace.yaml',
  'prettier.config.js',
  'tsconfig.app.json',
  'tsconfig.json',
  'tsconfig.node.json',
  'vite.config.ts',
  'vitest.config.ts'
];

for (const file of files) {
  const dir = path.dirname(file);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  
  if (fs.existsSync(file)) continue;

  if (file.endsWith('.tsx')) {
    const name = path.basename(file, '.tsx').replace(/[^a-zA-Z0-9]/g, '');
    let componentName = name.charAt(0).toUpperCase() + name.slice(1) || 'Placeholder';
    fs.writeFileSync(file, `import React from 'react';\nexport function ${componentName}() { return <div />; }\nexport default ${componentName};\n`);
  } else if (file.endsWith('.ts')) {
    if (file === 'convex/schema.ts') {
        fs.writeFileSync(file, `import { defineSchema, defineTable } from "convex/server";\nexport default defineSchema({});\n`);
    } else {
        fs.writeFileSync(file, `export {};\n`);
    }
  } else if (file.endsWith('.json')) {
      fs.writeFileSync(file, `{}`);
  } else {
    fs.writeFileSync(file, '');
  }
}

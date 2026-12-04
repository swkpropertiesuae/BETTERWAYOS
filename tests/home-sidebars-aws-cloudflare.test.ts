import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { DEFAULT_UI_CONFIG } from '@/lib/ui-customizer';
import { sanitizeCompanyUiConfig } from '@/lib/office/owner-config';
import { GET as healthGet } from '@/app/api/health/route';

const read = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');

describe('Home Layout, Card Hover Defaults, Fit-Screen Sidebars & AWS/Cloudflare Deployment', () => {
  it('orders the Home side box strictly: Today Live Pulse -> Office Reminders -> Assigned Tasks -> Pinned Workflow, with Expense Log In at the bottom', () => {
    const home = read('src/app/os/page.tsx');
    const sticky = read('src/components/office/HomeStickyBoard.tsx');

    const allSectionsIdx = home.indexOf('All sections');
    const pulseIdx = home.indexOf('Today · Live Pulse');
    const stickyIdx = home.indexOf('<HomeStickyBoard layout="sidebox" />');
    const pinnedIdx = home.indexOf('aria-label="Pinned Workflow"');
    const expenseIdx = home.indexOf('<HomeExpensePettyCashHub mode="compact" />');

    expect(allSectionsIdx).toBeGreaterThan(-1);
    expect(pulseIdx).toBeGreaterThan(allSectionsIdx);
    expect(stickyIdx).toBeGreaterThan(pulseIdx);
    expect(pinnedIdx).toBeGreaterThan(stickyIdx);
    expect(expenseIdx).toBeGreaterThan(pinnedIdx);

    // Inside HomeStickyBoard, Office Reminders section must render strictly before Assigned Tasks section
    const remindersIdx = sticky.indexOf('aria-label="Office Reminders"');
    const tasksIdx = sticky.indexOf('id="assigned-tasks"');
    expect(remindersIdx).toBeGreaterThan(-1);
    expect(tasksIdx).toBeGreaterThan(remindersIdx);
  });

  it('removes Live Workspace Popup from Home by default and exposes it inside Customise UI', () => {
    expect(DEFAULT_UI_CONFIG.showLiveWorkspacePopup).toBe(false);
    expect(sanitizeCompanyUiConfig({})?.showLiveWorkspacePopup).toBe(false);
    expect(sanitizeCompanyUiConfig({ showLiveWorkspacePopup: true })?.showLiveWorkspacePopup).toBe(true);

    const shell = read('src/components/os/OsShell.tsx');
    const drawer = read('src/components/os/CustomiseUiDrawer.tsx');

    expect(shell).toContain('showLiveWorkspacePopup');
    expect(shell).toContain('bw:open-workspace-popup');
    expect(drawer).toContain('showLiveWorkspacePopup');
    expect(drawer).toContain('bw:open-workspace-popup');
    expect(drawer).toContain('Open Live Workspace Popup');
  });

  it('disables card hover & animation effects by default while preserving full controls in Customise UI', () => {
    expect(DEFAULT_UI_CONFIG.cardHoverEffect).toBe('none');
    expect(DEFAULT_UI_CONFIG.cardMotionEnabled).toBe(false);

    const sanitizedDefault = sanitizeCompanyUiConfig({});
    expect(sanitizedDefault?.cardHoverEffect).toBe('none');
    expect(sanitizedDefault?.cardMotionEnabled).toBe(false);

    const sanitizedOptIn = sanitizeCompanyUiConfig({ cardHoverEffect: 'lift-2px', cardMotionEnabled: true });
    expect(sanitizedOptIn?.cardHoverEffect).toBe('lift-2px');
    expect(sanitizedOptIn?.cardMotionEnabled).toBe(true);

    const globalsCss = read('src/app/globals.css');
    const shellCss = read('src/app/styles/shell.css');
    const drawer = read('src/components/os/CustomiseUiDrawer.tsx');

    // Card motion gated behind data-bw-card-motion='on'
    expect(globalsCss).toContain("html[data-bw-card-motion='on']");
    // Customise UI hover presets remain functional when selected
    expect(globalsCss).toContain("html[data-bw-card-hover='lift-2px']");
    expect(globalsCss).toContain("html[data-bw-card-hover='border-accent']");
    expect(shellCss).toContain("html[data-bw-card-hover]:not([data-bw-card-hover='none'])");
    expect(drawer).toContain('cardHoverEffect');
    expect(drawer).toContain('cardMotionEnabled');
  });

  it('fits opening frontend sidebars to screen with visible Back button and provides Dedicated Sidebar Page (/os/sidebar)', () => {
    const responsiveDrawer = read('src/components/os/ResponsiveSidebarDrawer.tsx');
    expect(responsiveDrawer).toContain('100dvh');
    expect(responsiveDrawer).toContain('Back');
    expect(responsiveDrawer).toContain('Full Screen');

    for (const file of [
      'src/components/os/CustomiseUiDrawer.tsx',
      'src/components/os/TaskFollowUpDrawer.tsx',
      'src/components/workspace/CaseLoginWorkbench.tsx',
      'src/app/os/pipeline/page.tsx',
    ]) {
      expect(read(file), `${file} should use ResponsiveSidebarDrawer`).toContain('ResponsiveSidebarDrawer');
    }

    const dedicatedSidebar = read('src/app/os/sidebar/page.tsx');
    expect(dedicatedSidebar).toContain('Dedicated Sidebar');
    expect(dedicatedSidebar).toContain('Back');

    const shell = read('src/components/os/OsShell.tsx');
    expect(shell).toContain('/os/sidebar');
    expect(shell).toContain('100dvh');

    const docStudio = read('src/components/os/DocumentPreviewStudio.tsx');
    expect(docStudio).toContain('100dvh');
    expect(docStudio).toContain('Back');

    const inside = read('src/app/os/inside/page.tsx');
    expect(inside).toContain('100dvh');
    expect(inside).toContain('Back');
  });

  it('configures Cloudflare domain + AWS standalone deployment, proxy-safe middleware, health liveness, and IaC artifacts', async () => {
    const nextConfig = read('next.config.ts');
    expect(nextConfig).toContain("output: 'standalone'");
    expect(nextConfig).toContain('https://*.betterwaymortgages.com');

    const middleware = read('src/middleware.ts');
    expect(middleware).toContain('resolvePublicOrigin');
    expect(middleware).toContain('BW_ALLOWED_ORIGINS');
    expect(middleware).toContain('BW_TRUST_CLOUDFLARE');
    expect(middleware).not.toContain("new URL('/login', req.url)");

    const dockerfile = read('Dockerfile');
    expect(dockerfile).toContain('.next/standalone');
    expect(dockerfile).toContain('BW_TRUST_CLOUDFLARE=true');
    expect(dockerfile).toContain('/api/health?mode=live');
    expect(dockerfile).toContain('CMD ["node", "server.js"]');

    const apprunner = read('apprunner.yaml');
    expect(apprunner).toContain('node .next/standalone/server.js');
    expect(apprunner).toContain('BW_TRUST_CLOUDFLARE');
    expect(apprunner).toContain('https://os.betterwaymortgages.com');

    const ecsTask = JSON.parse(read('infra/aws/ecs-task-definition.json'));
    expect(ecsTask.requiresCompatibilities).toContain('FARGATE');
    expect(ecsTask.containerDefinitions[0].portMappings[0].containerPort).toBe(3001);

    const nginx = read('infra/aws/nginx-cloudflare.conf');
    expect(nginx).toContain('real_ip_header CF-Connecting-IP');
    expect(nginx).toContain('os.betterwaymortgages.com');

    expect(read('infra/aws/docker-compose.aws.yml')).toContain('BW_TRUST_CLOUDFLARE: "true"');
    expect(read('.github/workflows/deploy-aws.yml')).toContain('amazon-ecr-login');
    expect(read('docs/AWS_CLOUDFLARE_DEPLOYMENT.md')).toContain('Full (strict)');

    // Live container liveness probe returns 200 without requiring DB round-trip
    const liveRes = await healthGet(new Request('https://os.betterwaymortgages.com/api/health?mode=live'));
    expect(liveRes.status).toBe(200);
    const liveBody = (await liveRes.json()) as { ok: boolean; mode: string; status: string };
    expect(liveBody.ok).toBe(true);
    expect(liveBody.mode).toBe('live');
    expect(liveBody.status).toBe('alive');
  });
});

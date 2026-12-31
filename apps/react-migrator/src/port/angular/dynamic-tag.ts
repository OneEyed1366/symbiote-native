import type { IDrawn } from './content-tree.ts';

export function dynamicMarkup(part: IDrawn, inner: string): string {
  const { key } = part;
  const template = inner
    ? `<ng-template #${key}Content>${inner}</ng-template>`
    : '';
  const content = inner
    ? ` [ngComponentOutletContent]="${key}ContentFor(scope.${key}Type())"`
    : '';
  const ref = part.ref ? ` #${key}` : '';
  const outlet = `<ng-container${ref} [ngComponentOutlet]="scope.${key}Type()" [ngComponentOutletInputs]="{ forwardedProps: scope.${key}Props() }"${content} />`;
  const body = part.condition
    ? `@if (scope.${key}Shown()) { ${outlet} }`
    : outlet;
  return template + body;
}

export function projectionLines(key: string): string[] {
  return [
    `  private ${key}Template?: TemplateRef<unknown>;`,
    `  private ${key}View?: ReturnType<TemplateRef<unknown>['createEmbeddedView']>;`,
    `  private ${key}ShownType: unknown;`,
    `  ${key}Nodes: NgComponentOutlet['ngComponentOutletContent'] = [];`,
    `  private readonly ${key}Destroy = inject(DestroyRef);`,
    `  @ViewChild('${key}Content', { static: true }) set ${key}Content(template: TemplateRef<unknown>) {`,
    `    this.${key}Template = template;`,
    `    this.${key}Destroy.onDestroy(() => this.${key}Clear());`,
    '  }',
    `  private ${key}Clear(): void {`,
    `    const view = this.${key}View;`,
    `    this.${key}View = undefined;`,
    '    view?.destroy();',
    '  }',
    `  ${key}ContentFor(type: unknown): NgComponentOutlet['ngComponentOutletContent'] {`,
    `    if (type !== this.${key}ShownType) {`,
    `      this.${key}ShownType = type;`,
    `      this.${key}Clear();`,
    `      if (this.${key}Template) {`,
    `        const view = this.${key}Template.createEmbeddedView({});`,
    '        view.detectChanges();',
    `        this.${key}View = view;`,
    `        this.${key}Nodes = [view.rootNodes];`,
    '      }',
    '    }',
    `    return this.${key}Nodes;`,
    '  }',
  ];
}

export function dynamicRefLines(key: string): string[] {
  return [
    `  @ViewChild('${key}', { read: NgComponentOutlet }) ${key}Outlet?: NgComponentOutlet<import('@symbiote-native/angular').IHostInstance>;`,
    `  ${key}Sync(): void {`,
    `    this.handOver(this.scope.${key}Ref(), this.${key}Outlet?.componentInstance ?? null);`,
    '  }',
  ];
}

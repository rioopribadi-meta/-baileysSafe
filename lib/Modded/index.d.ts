/* Distribución mantenida de Kage-Baileys por xrljosedv. Los avisos y licencias originales se conservan en LICENSE y NOTICE.md. */
export declare class A2UI {
    constructor(options?: { catalogId?: string; version?: string });
    text(text: string, options?: { id?: string; variant?: string }): string;
    image(url: string, options?: { id?: string; variant?: string; fit?: string }): string;
    video(url: string, options?: { id?: string }): string;
    checkbox(label: string, options?: { id?: string; value?: boolean }): string;
    textField(label: string, options?: { id?: string; variant?: string }): string;
    button(childId: string, options?: { id?: string; variant?: string; action: any }): string;
    card(childId: string, options?: { id?: string }): string;
    column(children?: string[], options?: { id?: string; justify?: string; align?: string }): string;
    row(children?: string[], options?: { id?: string }): string;
    divider(options?: { id?: string }): string;
    choicePicker(label: string, options: Array<{ label: string; value: string }>, opts?: { id?: string; variant?: string; value?: any; displayStyle?: string; filterable?: boolean }): string;
    root(children: string[]): this;
    listCard(options?: { title: string; items: any[]; fallbackText?: string; uuid?: string }): this;
    build(options?: { uuid?: string; surfaceId?: string; type?: string; wrapped?: boolean }): { uuid: string; data: string; type: string; fallback?: string };
}
export declare function convertA2UIButtons(buttons?: any[]): any[];
export declare function sendA2UIWidget(client: any, jid: string, options?: any): Promise<any>;
export declare function wrapA2UIText(text: string, maxLineLength?: number): string;
export declare function makeA2UIHelper<T>(sock: T): T;
export declare function installRichFix<T>(sock: T): T;
export declare function newRichId(sock?: any): string;
export declare function stringifyEscaped(obj: any): string;
export declare function verificationMetadata(): any;
export declare function richOf(message: any): any;
export declare function editTargetOf(message: any): string | null;
export declare function buildRichEdit(jid: string, id: string, message: any): any;
export declare function sendHtml(sock: any, jid: string, html: string, opts?: any): Promise<any>;
export declare function sendHtmlAIRich(sock: any, jid: string, html: string, opts?: any): Promise<any>;
export declare function buildRichHtmlPayload(html: string, label: string, botJid: string, quoted?: any, trusted?: any[]): any;
export declare function makeRichHelper<T>(sock: T): T;

export declare class JarvisRich {
    constructor(sock: any, options?: any);
    setBotJid(botJid: string): this;
    setForwardingScore(score: number): this;
    setVerification(proofsOrMeta: any): this;
    setContextInfo(ctx: any): this;
    setText(text: string): this;
    addText(text: string): this;
    text(text: string): this;
    addAudio(source: any, opts?: any): this;
    addPodcast(source: any, opts?: any): this;
    addImage(source: any, opts?: any): this;
    addUploadedMedia(meta?: any): this;
    build(opts?: any): Promise<{ message: any; unifiedJson: any; jarvisEnvelope: any }>;
    send(jid: string, opts?: any): Promise<any>;
}
export declare function sendJarvisRich(sock: any, jid: string, config?: any, opts?: any): Promise<any>;
export declare function decodeUnifiedData(data: any): any;
export declare function decodeJarvisEnvelope(msg: any): any;
export declare function downloadJarvisMedia(mediaEntry: any): Promise<Buffer>;
export declare function readAnyMessage(msg: any): any;
export declare function buildReviewAndPay(config?: any): any;
export declare function sendReviewAndPay(sock: any, jid: string, config?: any, options?: any): Promise<any>;
export declare function sendInteractiveButtons(sock: any, jid: string, config?: any): Promise<any>;

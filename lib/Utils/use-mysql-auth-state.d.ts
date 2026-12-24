/* Distribución mantenida de Kage-Baileys por xrljosedv. Los avisos y licencias originales se conservan en LICENSE y NOTICE.md. */
export interface MySQLAuthStateOptions {
    pool?: any;
    uri?: string;
    config?: any;
    table?: string;
    session?: string;
}
export function useMySQLAuthState(opts?: MySQLAuthStateOptions): Promise<{
    state: {
        creds: any;
        keys: {
            get: (type: any, ids: any) => Promise<{}>;
            set: (data: any) => Promise<void>;
        };
    };
    saveCreds: () => Promise<void>;
    clearAuth: () => Promise<void>;
    close: () => Promise<void>;
}>;

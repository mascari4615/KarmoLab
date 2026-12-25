import { t, loadNamespace } from '../../lib/i18n';

interface TlIndexPublishedItem {
    id?: string;
    title?: string;
    url?: string;
    [key: string]: unknown;
}

interface TlIndexNamespace {
    injectStyles?: () => void;
    state: {
        loadState: () => void;
        getState: () => {
            currentInstanceId?: string | null;
            instances?: Record<string, unknown>;
            [key: string]: unknown;
        };
        isPublishedMode: () => boolean;
    };
    publish?: {
        getPublishedIndex?: () => Promise<TlIndexPublishedItem[]>;
        openPublishedDirect?: (
            url: string,
            meta: { id?: string; title?: string; url: string; tierlistGroup?: string },
            stillWanted?: () => boolean
        ) => Promise<void>;
    };
    render: {
        publishedIndexGroup?: (item: TlIndexPublishedItem) => string;
        setContainers: (containers: {
            editor?: HTMLElement;
            list?: HTMLElement;
            stats?: HTMLElement;
        }) => void;
        renderEditor: () => void;
        renderListTab: () => void;
        renderStats: () => void;
    };
    absorbPack?: () => Promise<boolean>;
}

(function () {
    const T = (window.Tierlist = window.Tierlist || {}) as unknown as TlIndexNamespace;

    T.injectStyles?.();
    T.state.loadState();

    /** publish.js 캐시 구버전이어도 동작하도록 index에서 직접 부트스트랩 */
    (async function bootstrapDefaultEmbedded() {
        const pub = T.publish;
        if (!pub || typeof pub.getPublishedIndex !== 'function' || typeof pub.openPublishedDirect !== 'function') return;
        /* 받는 사이 표가 생기거나 (표 우물에서 건넨 것, 직접 만든 것) 다른 표를 열었으면 기본 표가 덮으면 안 됨 */
        const nothingOpen = (): boolean => {
            const st = T.state.getState();
            return !T.state.isPublishedMode() && !(st.currentInstanceId && st.instances?.[st.currentInstanceId]);
        };
        if (!nothingOpen()) return;
        let items: TlIndexPublishedItem[];
        try { items = await pub.getPublishedIndex(); } catch { return; }
        if (!items.length) return;
        const first = items[0];
        if (!first?.url) return;
        try {
            const grp = T.render?.publishedIndexGroup?.(first) === 'karmo' ? 'karmo' : 'catalog';
            await pub.openPublishedDirect(first.url, {
                id: first.id,
                title: first.title,
                url: first.url,
                tierlistGroup: grp,
            }, nothingOpen);
        } catch { /* 네트워크/JSON 오류 시 무시 */ }
    })();

    Toolbox.register({
        ...Toolbox.getLazyWidgetPublicMeta?.('tierlist'),
        tabs: [
            {
                id: 'tl-edit',
                label: t('tierlist.tab.edit', undefined, '편집'),
                /* 그리기 전에 말 묶음을 받는다. 화면 글자가 전부 이 안에서 만들어진다. */
                build(container: HTMLElement) {
                    void loadNamespace('tierlist').then(async () => {
                        T.render.setContainers({ editor: container });
                        /* 건네받은 표부터. 셸은 도구를 다시 열 때마다 여기를 부름. `?.` = from-pack.js 만 캐시 구버전일 때 */
                        if (!await T.absorbPack?.()) T.render.renderEditor();
                    });
                }
            },
            {
                id: 'tl-list',
                label: t('tierlist.tab.list', undefined, '목록'),
                /* 그리기 전에 말 묶음을 받는다. 화면 글자가 전부 이 안에서 만들어진다. */
                build(container: HTMLElement) {
                    void loadNamespace('tierlist').then(() => {
                        T.render.setContainers({ list: container });
                        T.render.renderListTab();
                    });
                }
            },
            {
                id: 'tl-stats',
                label: t('tierlist.tab.stats', undefined, '통계'),
                /* 그리기 전에 말 묶음을 받는다. 화면 글자가 전부 이 안에서 만들어진다. */
                build(container: HTMLElement) {
                    void loadNamespace('tierlist').then(() => {
                        T.render.setContainers({ stats: container });
                        T.render.renderStats();
                    });
                }
            },
        ]
    });
})();


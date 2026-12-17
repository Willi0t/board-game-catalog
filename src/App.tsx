import type { PrintProgress } from './components/PrintCatalog/PrintCatalog';
import { fetchOwned } from './utils/fetchOwned';
import useCollections from './hooks/useCollections';
import { useLanguage } from './i18n/LanguageContext';
import {
  lazy,
  Suspense,
  useEffect,
  useState,
  useRef,
  type CSSProperties,
} from 'react';
import games from './data/games';
import { resolveGameColors } from './constants/placeholderThemes';
import type { GameSummary } from './types/game';
import styles from './App.module.css';

import useFavorites from './hooks/useFavorites';
import type { LibraryView } from './utils/filterGames';
import useCatalog from './hooks/useCatalog';
import useGamePicker from './hooks/useGamePicker';
import { OwnedCollectionContext } from './hooks/useOwnedCollection';
import useGamePanels from './hooks/useGamePanels';
import useMediaQuery from './hooks/useMediaQuery';
import GameInfoPanel from './components/GameInfoPanel/GameInfoPanel';
import Sidebar from './components/Sidebar/Sidebar';
import Header from './components/Header/Header';
import CatalogToolbar from './components/CatalogToolbar/CatalogToolbar';
import GameCollection from './components/GameCollection/GameCollection';
import CollectionLoading, {
  LoadAnnouncer,
} from './components/CollectionLoading/CollectionLoading';
import ImageModal from './components/ImageModal/ImageModal';
const loadDetailViews = () => import('./components/DetailViews/DetailViews');
const GameDetails = lazy(() =>
  loadDetailViews().then(({ GameDetailsView }) => ({
    default: GameDetailsView,
  })),
);
const GameDetailDrawer = lazy(() =>
  loadDetailViews().then(({ GameDetailDrawerView }) => ({
    default: GameDetailDrawerView,
  })),
);
const PrintCatalog = lazy(
  () => import('./components/PrintCatalog/PrintCatalog'),
);
const GamePicker = lazy(() => import('./components/GamePicker/GamePicker'));
const GamePickerResult = lazy(
  () => import('./components/GamePickerResult/GamePickerResult'),
);

export default function App() {
  const collections = useCollections(games, fetchOwned);
  // In a BGG collection every game is owned, so availability is hidden.
  return (
    <OwnedCollectionContext
      value={collections.collection?.bggOnly !== undefined}
    >
      <Library key={collections.revision} collections={collections} />
      <LoadAnnouncer
        load={collections.load}
        loadedCount={collections.loadedCount}
      />
    </OwnedCollectionContext>
  );
}

function Library({
  collections,
}: {
  collections: ReturnType<typeof useCollections>;
}) {
  const { t, language } = useLanguage();
  const load = collections.load;
  const { favorites, toggleFavorite } = useFavorites();
  const picker = useGamePicker();
  const [aiIds, setAiIds] = useState<string[] | null>(null);

  const library = collections.collection?.games ?? games;
  const catalog = useCatalog(
    library,
    favorites,
    picker.matchedGames,
    aiIds,
    language,
  );
  const clearAi = () => setAiIds(null);
  const recommend = (ids: string[]) => {
    const valid = [...new Set(ids)].filter((id) =>
      library.some((g) => g.id === id),
    );
    if (!valid.length) return;
    picker.clearResults();
    setAiIds(valid);
    picker.close();
  };
  const isMobile = useMediaQuery('(max-width: 900px)');
  // Phones open the details only on request; fetch them, with the game
  // descriptions in the current language, once the page is idle.
  useEffect(() => {
    const prefetch = () =>
      void loadDetailViews().then(({ loadDescriptions }) =>
        loadDescriptions(language),
      );
    if (document.readyState === 'complete') {
      const timer = setTimeout(prefetch, 1000);
      return () => clearTimeout(timer);
    }
    window.addEventListener('load', prefetch, { once: true });
    return () => window.removeEventListener('load', prefetch);
  }, [language]);
  const { mobilePanel, detailDrawer, imageModal, tab, setTab, showGameInfo } =
    useGamePanels(catalog.selectedGame?.id ?? null, isMobile);
  const libraryRef = useRef<HTMLElement>(null);
  const printOpener = useRef<HTMLButtonElement>(null);
  const [printProgress, setPrintProgress] = useState<PrintProgress>();
  const [printOpen, setPrintOpen] = useState(false);
  const selectedGame = catalog.selectedGame;
  const view = aiIds
    ? 'aiResults'
    : picker.appliedCriteria
      ? 'guideResults'
      : catalog.filters.libraryView === 'favorites'
        ? 'favorites'
        : 'allGames';
  const themeGame = detailDrawer.game ?? selectedGame;
  const { tint, accent } = themeGame
    ? resolveGameColors(themeGame)
    : { tint: '#e9e4ed', accent: '#815467' };
  const selectedCardColor = selectedGame
    ? (selectedGame.cardTint ?? resolveGameColors(selectedGame).accent)
    : undefined;

  const reset = () => {
    clearAi();
    picker.clearResults();
    catalog.resetFilters();
  };
  const changeLibraryView = (view: LibraryView) => {
    clearAi();
    picker.clearResults();
    catalog.updateFilter('libraryView', view);
  };
  const changeTag = (field: 'gameType' | 'mechanic', value: string) => {
    clearAi();
    picker.clearResults();
    catalog.updateFilter(field, value);
  };
  const selectGame = (game: GameSummary, trigger: HTMLButtonElement) => {
    catalog.selectGame(game);
    showGameInfo(game, trigger);
  };
  const openDetails = (game: GameSummary, trigger: HTMLButtonElement) => {
    catalog.selectGame(game);
    detailDrawer.open(game, trigger);
  };
  const themeStyle: CSSProperties & {
    '--tint': string;
    '--accent': string;
    '--selected-card-color'?: string;
  } = {
    '--tint': tint,
    '--accent': accent,
    '--selected-card-color': selectedCardColor,
  };
  return (
    <div
      className={styles['app']}
      data-has-selection={selectedGame ? true : undefined}
      style={themeStyle}
    >
      <Sidebar
        collections={collections}
        printOpener={printOpener}
        onOpenPrint={() => setPrintOpen(true)}
        games={library}
        favorites={favorites.filter((id) =>
          library.some((game) => game.id === id),
        )}
        libraryView={
          aiIds || picker.appliedCriteria ? null : catalog.filters.libraryView
        }
        gameType={
          aiIds || picker.appliedCriteria ? '' : catalog.filters.gameType
        }
        mechanic={
          aiIds || picker.appliedCriteria ? '' : catalog.filters.mechanic
        }
        onLibraryViewChange={changeLibraryView}
        onGameTypeChange={(value) => changeTag('gameType', value)}
        onMechanicChange={(value) => changeTag('mechanic', value)}
        onReset={reset}
      />
      <main ref={libraryRef} tabIndex={-1} className={styles['workspace']}>
        <Header
          contentClassName={styles['workspace-inner']}
          view={view}
          onOpenPicker={picker.open}
        >
          <div className={styles['collection-layout']}>
            <div className={styles['catalog-column']}>
              {aiIds ? (
                <section
                  className={styles.aiResults}
                  aria-label={t('aiResults')}
                >
                  <strong>{t('aiResults')}</strong>
                  <button onClick={clearAi}>{t('clearAi')}</button>
                </section>
              ) : picker.appliedCriteria ? (
                <Suspense fallback={null}>
                  <GamePickerResult
                    games={library}
                    criteria={picker.appliedCriteria}
                    mode={picker.appliedMode ?? 'advanced'}
                    count={catalog.visibleGames.length}
                    onEdit={picker.open}
                    onClear={picker.clearResults}
                  />
                </Suspense>
              ) : (
                <CatalogToolbar
                  {...catalog.filters}
                  onMechanicChange={(value) => changeTag('mechanic', value)}
                  onGameTypeChange={(value) => changeTag('gameType', value)}
                  onAvailabilityChange={(value) =>
                    catalog.updateFilter('availability', value)
                  }
                  onReset={reset}
                  onQueryChange={(value) =>
                    catalog.updateFilter('query', value)
                  }
                  onPlayersChange={(value) =>
                    catalog.updateFilter('players', value)
                  }
                  onDurationChange={(value) =>
                    catalog.updateFilter('duration', value)
                  }
                  disabled={!!load}
                />
              )}
              <GameCollection
                games={catalog.visibleGames}
                selectedGame={selectedGame}
                favorites={favorites}
                sort={catalog.sort}
                onSortChange={
                  aiIds || picker.appliedCriteria ? undefined : catalog.setSort
                }
                onSelectGame={selectGame}
                onOpenDetails={openDetails}
                onReset={
                  picker.appliedCriteria
                    ? (trigger) => picker.open(trigger)
                    : reset
                }
                isPickerResult={picker.appliedCriteria !== null}
                appear={collections.loadedCount !== undefined}
                loading={
                  load && {
                    title: t('loadingCollectionNamed', load.name),
                    view: (
                      <CollectionLoading
                        load={load}
                        onRetry={collections.retryLoad}
                        onCancel={collections.cancelLoad}
                      />
                    ),
                  }
                }
              />
            </div>
            {/* Until the games are in, the panel shows only its outline. */}
            <GameInfoPanel
              gameId={load ? undefined : selectedGame?.id}
              loading={
                load && { animated: !load.error, leaving: !!load.leaving }
              }
              appear={collections.loadedCount !== undefined}
              isMobile={isMobile}
              isOpen={mobilePanel.isOpen}
              onClose={mobilePanel.close}
              openerRef={mobilePanel.openerRef}
              fallbackRef={libraryRef}
              panelRef={mobilePanel.panelRef}
            >
              {selectedGame && (
                <Suspense fallback={null}>
                  <GameDetails
                    game={selectedGame}
                    isFavorite={favorites.includes(selectedGame.id)}
                    onToggleFavorite={toggleFavorite}
                    tab={tab}
                    onTabChange={setTab}
                    onOpenImage={imageModal.open}
                    onShowMore={isMobile ? undefined : openDetails}
                    collectionIndex={library.indexOf(selectedGame) + 1}
                  />
                </Suspense>
              )}
            </GameInfoPanel>
          </div>
        </Header>
      </main>
      {printOpen && (
        <Suspense fallback={null}>
          <PrintCatalog
            collection={collections.collection}
            collectionKey={collections.active}
            games={games}
            visibleGames={catalog.visibleGames}
            openerRef={printOpener}
            fallbackRef={libraryRef}
            progress={printProgress}
            onClose={(progress) => {
              setPrintProgress(progress);
              setPrintOpen(false);
            }}
          />
        </Suspense>
      )}
      {picker.isOpen && (
        <Suspense fallback={null}>
          <GamePicker
            games={library}
            onClose={picker.close}
            criteria={picker.criteria}
            onCriteriaChange={picker.setCriteria}
            onApply={(matches, mode) => {
              clearAi();
              picker.apply(matches, mode);
            }}
            initialMode={picker.initialMode}
            onRecommend={recommend}
            openerRef={picker.openerRef}
            fallbackRef={libraryRef}
          />
        </Suspense>
      )}
      {detailDrawer.game && (
        <Suspense fallback={null}>
          <GameDetailDrawer
            game={detailDrawer.game}
            isFavorite={favorites.includes(detailDrawer.game.id)}
            onToggleFavorite={toggleFavorite}
            onClose={detailDrawer.close}
            onOpenImage={imageModal.open}
            openerRef={detailDrawer.openerRef}
            fallbackRef={
              isMobile && mobilePanel.isOpen ? mobilePanel.panelRef : libraryRef
            }
            panelRef={detailDrawer.panelRef}
          />
        </Suspense>
      )}
      {imageModal.image && (
        <ImageModal
          modal={imageModal.image}
          images={imageModal.images}
          onClose={imageModal.close}
          openerRef={imageModal.openerRef}
          fallbackRef={
            detailDrawer.game
              ? detailDrawer.panelRef
              : isMobile && mobilePanel.isOpen
                ? mobilePanel.panelRef
                : libraryRef
          }
        />
      )}
    </div>
  );
}

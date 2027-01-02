import { department } from './state/department';
import { ACESFilmicToneMapping, Euler, Group, type Mesh, type Object3D, PCFShadowMap, PerspectiveCamera, Quaternion, Raycaster, Scene, SRGBColorSpace, Vector2, Vector3, WebGLRenderer } from 'three';
import { createToolProps, type ToolSpot } from './items/toolProps';
import { MY_BED, MY_ROOM } from './story/storyData';
import { lakeHand } from './campus/lakeHand';
import { createHiddenForms } from './character/hiddenForms';
import { playerName, studentId } from './state/playerName';
import { flight as forecourt, forecourtStairs } from './buildings/forecourtStairs';
import { basementLift } from './buildings/basementClubLayout';
import { stairLevels } from './buildings/bookshopStair';
import { hallGlazing, lakesideEntrances } from './buildings/lakesideEntrances';
import { cooperativeEntrance, cooperativeStorefront } from './buildings/cooperativeEntrance';
import { healthCenter } from './buildings/healthCenterLayout';
import { createPhoneCamera } from './game/phoneCamera';
import { awakeView, createAwakeCamera } from './game/awakeView';
import { examHud, examRoom } from './game/examRoom';
import { addPhoto } from './state/album';
import { createWorld } from 'bitecs';
import { BIKE, CAMERA, CHARACTER, FIXED_DT, FLOORPLAN_INTERIOR_IDS, FLOORPLAN_INTERIORS, MAX_SUBSTEPS, RENDER } from './config';
import { createAudioBus } from './audio/audio';
import { blockDevtoolsKeys } from './input/devtoolsKeys';
import { createFullscreen } from './input/fullscreen';
import { createPointerLock } from './input/pointerLock';
import { createSession, type GameApi } from './game/session';
import { installHotkeys } from './game/hotkeys';
import { dispatch, drainCommands, type GameCommand } from './state/commands';
import { bindStreetView, updateStreetView } from './tools/streetViewSync';
import { installSurvey } from './tools/svSurvey';
import { START_MINUTES, actions, gameStore, type GameState } from './state/store';
import { ITEMS, STALL_MENUS, type ItemId } from './state/items';
import type { Settings } from './state/settings';
import { telemetry } from './state/telemetry';
import { createCoinSystem } from './ecs/systems/coins';
import { mountUI } from './ui/App';
import { ResourceTracker } from './core/resources';
import { RAPIER, initPhysics } from './physics/physics';
import { Action, createInput } from './input/input';
import { bindTouchActions, bindTouchInput, IOS, isTouchDevice } from './input/touchBridge';
import { ToonPalette, createOutlineMaterial, createToonRamp } from './render/toon';
import { campusTreeGeometry, createCampusWorld } from './campus/campusWorld';
import { facadeStyleOf, type FacadeData } from './campus/facadeTypes';
import {
  cameraTransparentHandles,
  buildingFootprintRings,
  buildingGroundHoles,
  createHandBuiltBuilding,
  loadBuildingSource,
  type HandBuiltBuilding,
  type Interactable,
  type Seat,
} from './buildings/buildingWorld';
import { createInteriorManager } from './interiors/interiorManager';
import { frameWork } from './core/frameWork';
import { hideTooSmall } from './core/staticMerge';
import { compileAhead } from './core/compileAhead';
import { skipStillMatrices } from './core/stillMatrices';
import { setOccluders, type OccluderGroup } from './core/occlusion';
import { createSpeedFx } from './ui/speedFx';
import { leaveOutUnseen, LIGHT_VIEW, VIEW } from './core/phoneView';
import { createTextureBudget } from './core/textureBudget';
import { viewHeight, viewWidth, watchView } from './core/viewSize';
import { createStripColour } from './ui/stripColour';
import { createCanvasSaver } from './core/canvasSaver';
import { hideFarInstances } from './core/instanceCulling';
import { createAutoResolution } from './core/autoResolution';
import type { TracedIndex } from './buildings/buildingTypes';
import { campusCoinSpots } from './campus/coinSpots';
import type { CampusData } from './campus/campusTypes';
import { spawnPlayer } from './ecs/spawn';
import { createAssetLoader } from './assets/loader';
import { buildProceduralCharacter, loadCharacterModel, type CharacterModel } from './character/characterModel';
import { ANIM_NAMES, AnimState, CharacterMotor, Transform, Velocity } from './ecs/components';
import { bodies, colliders, objects } from './ecs/registry';
import { CAPSULE_CENTER_OFFSET, createCharacterControllerSystem, type MoveModifiers } from './ecs/systems/characterController';
import { SCOOTER_SPEED_FACTOR, createBikeSystem } from './bikes/bikeSystem';
import { createTraffic } from './ambient/traffic';
import { WIND_SEATS, createStoryRuntime, storyEvents, type StoryFrame } from './story/storyRuntime';
import { clubCover } from './ui/club/cover';
import { B1_FLOOR, FAIR_CENTRE, boothOf } from './story/clubBooths';
import { storyActions, storyStore } from './state/story';
import { createNavPointer } from './game/navPointer';
import { sportFinished } from './minigames/sportsGames';
import { trackFinished } from './playground/playground';
import { createPlayground } from './playground/playground';
import { trackLayout } from './playground/trackLayout';
import { createCourts, markTennis, tennisFence } from './minigames/sportsCourts';
import { createSportsGames } from './minigames/sportsGames';
import { combineGames, createFieldGames } from './minigames/fieldGames';
import { RESTAURANTS } from './buildings/restaurants';
import { damp, dampAngle } from './core/math';
import { CAFETERIA_ID } from './campus/customFacades';
import { cafeteriaBikes, cafeteriaBlockers, cafeteriaClearings, createCafeteriaQuarter, reshapeCafeteria } from './campus/cafeteriaQuarter';
import { createSkyBridge } from './buildings/skyBridge';
import { createAutoDoors, type DoorSpec } from './buildings/autoDoors';
import { DOOR_HEIGHT, DOOR_WIDTH, buildingEntrance, hasInterior } from './campus/entrances';
import { SHELL_WALL } from './interiors/generateInterior';
import { createMgmtFeatures } from './buildings/mgmtFeatures';
import { createMgmtPathSteps } from './buildings/mgmtPathSteps';
import { STAIR_DOOR, MA_SHED_DEPTH, MA_SHED_SITES, createMgmtEntrance, entranceTreeFree, mgmtBikeSlots } from './buildings/mgmtEntrance';
import { createBikeSheds, shedBikes } from './buildings/bikeSheds';
import { addActivityCorner } from './buildings/activityCorner';
import { FORMULA_SCALE, FORMULA_SEAT_OFFSET } from './bikes/formulaCar';
import { addFormulaWorkshop } from './buildings/formulaWorkshop';
import { addHealingGarden } from './buildings/healingGarden';
import { addActivityAtrium } from './buildings/activityAtrium';
import { activityBikes, addActivityEntrance } from './buildings/activityEntrance';
import { createYuntayExterior, yuntayTreeFree } from './buildings/yuntayExterior';
import { createMdExterior, mdTreeFree, reshapeMgmt3 } from './buildings/mdExterior';
import { createDormFeatures, dormTreeFree } from './buildings/dormFeatures';
import { createDormCFacade, dormCFacadeTreeFree, dormCLobbyDoor } from './buildings/dormCFacade';
import { DORM_C_LOFT_TOP, DORM_C_ROOMS, DORM_C_ROOMS_FLOOR, DORM_C_UNIT_FLOOR, dormCRoomBeds, dormCUnit } from './buildings/dormCUnit';
import { createDormCUnitDecor } from './buildings/dormCUnitDecor';
import { COURT_LOW, courtPit, createMgmtCourtyard, mgmt3SouthLine, yunxiangMark } from './buildings/mgmtCourtyard';
import { createDormCourtyard, dormCourtPit } from './buildings/dormCourtyard';
import { createDormYard, dormRideables, dormYardClearings } from './campus/dormYard';
import { createDormPaving, dormPavingClearings } from './campus/dormPaving';
import { createDormCPlants, dormCPlantsClearings } from './campus/dormCPlants';
import { createRoadDrains } from './campus/roadDrains';
import { createDormLawnPath, dormLawnPathClearings, reshapeDormLawnPath } from './campus/dormLawnPath';
import { createGrassParking, grassParkingClearings } from './campus/grassParking';
import { createDormCJunction, dormCJunctionClearings, dormCJunctionGround } from './campus/dormCJunction';
import { constructionSites, constructionTreeFree, createConstructionFence } from './campus/constructionFence';
import { createHilifeStore } from './buildings/hilifeStore';
import { PONDS, WATER_Y, bridgeGround, activityLakeBank, waterLevel, createPonds, pondAt } from './campus/ponds';
import { createMaOffice } from './buildings/maOffice';
import { createMbLobby } from './buildings/mbLobby';
import { createMbForecourt, mbForecourtRing } from './buildings/mbForecourt';
import { createGuanyunTower, reshapeGuanyun } from './campus/guanyunTower';
import { createReviewStand, markReviewStand, reviewStandTreeFree } from './campus/reviewStand';
import { createSportsArea, fieldEventSites, markSportsArea, sportsAreaClearings } from './campus/sportsArea';
import { createDormG, dormGPit, dormGTreeFree, reshapeDormG } from './campus/dormG';
import { MAIN_GATE_GUARDHOUSE, createMainGate, gateTreeExclusions, inGateZone, relayGateRoads } from './campus/mainGate';
import { addBoundaryZone } from './campus/boundaryZone';
import { createBlockWallZone, createBlockWalls } from './campus/blockWall';
import { MB_SHED_DEPTH, MB_SHED_FRAME, MB_SHED_SITES, MA_NORTH_SHIFT, addMgmtKerbWalk, createMgmtRaisedWalks, createMgmtShedTrees, mgmtFrontageTreeFree, shiftMgmt1North, trimMgmt3South, turnMgmtCollege } from './buildings/mgmtSite';
import { applyBuildingFixes, copyDormCToD, reshapeDormB, reshapeDormEF, divideLongtan, includeLongtanRoad, remapSplitTraced, sealBuildings, splitDormC, streetscapeFixes, widenCampusRoads, widenLawnRoads, widenCentralAxis } from './campus/campusFixes';
import { createDesignRoad } from './campus/designRoad';
import { designRoadClearings, relayDesignRoad } from './campus/designRoadPlan';
import { activityWalkClearings, createActivityWalks, relayActivityWalks } from './campus/activityWalks';
import { DESIGN, createDesignQuarter, designBikes, designBlockers, designClearings, reshapeDesign } from './campus/designQuarter';
import { DORM_G_LOT, createDormGLot, dormGLotBlockers, dormGLotClearings, dormGLotRing, reshapeDormGLot } from './campus/dormGLot';
import { FUTURE, createFutureQuarter, futureBikes, futureBlockers, futureClearings, reshapeFuture } from './campus/futureQuarter';
import { moundAt } from './campus/mound';
import { createMound } from './campus/moundScene';
import { baseballBlockers, baseballClearings, createBaseballField, reshapeBaseball } from './campus/baseballField';
import { RINK_LOT, createRinkQuarter, reshapeRink, rinkBlockers, rinkClearings, rinkLotRing } from './campus/rinkQuarter';
import { STAFF, createStaffQuarter, reshapeStaff, staffBlockers, staffClearings } from './campus/staffQuarter';
import { createEastLot, eastLotBlockers, eastLotClearings, reshapeEastLot } from './campus/eastLot';
import { YUNXU, createYunxuQuarter, reshapeYunxu, yunxuBikes, yunxuBlockers, yunxuClearings } from './campus/yunxuQuarter';
import { ENGINEERING, createEngineeringQuarter, engineeringBikes, engineeringBlockers, engineeringClearings, reshapeEngineering } from './campus/engineeringQuarter';
import { RESEARCH, createResearchQuarter, researchBlockers, researchClearings, reshapeResearch } from './campus/researchQuarter';
import { HUMANITIES, createHumanitiesQuarter, humanitiesBikes, humanitiesBlockers, humanitiesClearings, reshapeHumanities } from './campus/humanitiesQuarter';
import { sunkenGrounds } from './campus/sunkenGrounds';
import { createLibraryQuarter, libraryQuarterClearings, reshapeLibraryQuarter } from './campus/libraryQuarter';
import { adminQuadBikes, adminQuadBlockers, adminQuadClearings, createAdminQuad, reshapeAdminQuad } from './campus/adminQuad';
import { createHumanitiesCorner, humanitiesCornerClearings, humanitiesCornerGround } from './campus/humanitiesCorner';
import { createLongtanJunction, longtanJunctionClearings, longtanJunctionGround, relayLongtanJunction } from './campus/longtanJunction';
import { createLongtanSidewalks } from './campus/longtanRoad';
import { createStaffGates, insideStaff, staffDetour } from './campus/staffGates';
import { createStaffGuard } from './campus/staffGuard';
import { tidyCrossings } from './campus/crossingTidy';
import { createMgmtCorner, mgmtCornerGround, relayMgmtCorner } from './campus/mgmtCorner';
import { createStreetscape, staffGateZone } from './campus/streetscape';
import { SCOOTER_LOTS, createScooterLots } from './campus/scooterLots';
import { createSensorGates } from './campus/sensorGates';
import { fountainSpot, inGateArea } from './campus/mainGate';
import { UNLABELLED_NAMES } from './campus/placeNames';
import { createBuildingTest } from './bikes/buildingTest';
import { findMascotJoints } from './character/mascot';
import { createOutfitter } from './character/outfit';
import { createAfterEffects } from './game/afterEffects';
import { createItemModel, type ItemModel } from './items/itemModels';
import { inspectView } from './items/inspectView';
import { RACE_ROUTE, tutorialOver } from './story/storyData';
import { addPunch, BODY_REST_Y, CLOCK_RATE, applyPose, computeCrouchPose, computeFallPose, computeLiePose, computeRidePose, computeSitPose, computeSwimPose, createPose, POSE_KEYS } from './character/pose';
import { lerpAngle } from './core/math';
import { FX, successFx } from './ui/fx';
import { stripEmoji } from './ui/icons';
import { outsideRing, safeTeleportTarget } from './game/teleport';
import { buildNavGraph, pathAhead, progressOn } from './game/navGraph';
import { createGroundSurface } from './game/groundSurface';
import { createNavigator, routeOf, type NavLink, type NavRoute } from './game/navigator';
import { createNavLine, legAhead, legLength, nearestOnLeg } from './game/navLine';
import { CHECKPOINT_KEY, INTERIOR_LAYOUT, loadProgress, saveProgress } from './state/saveGame';
import { animationSystem } from './ecs/systems/animation';
import { renderSyncSystem } from './ecs/systems/renderSync';
import { createThirdPersonCamera, type CameraFocus } from './camera/thirdPersonCamera';
import { createDebugHud } from './ui/debugHud';

const AUTOSAVE_SECONDS = 5;
/** How close you must be to a cyclist to take their bike (m). */
const ROB_REACH = 2.2;
/** How long a restored game waits for an upper floor to stream in. */
const FLOOR_WAIT_MS = 10000;
const MENU_ORBIT_RATE = 0.06;
const MENU_ORBIT_RADIUS = 95;
const MENU_ORBIT_HEIGHT = 46;
const PLAYER_MODEL_URL = `${import.meta.env.BASE_URL}models/mascot.glb`;
const CAMPUS_DATA_URL = `${import.meta.env.BASE_URL}data/campus.json`;
const LIBRARY_URL = `${import.meta.env.BASE_URL}data/buildings/library.json`;
/** Other hand-traced buildings (scripts/floorplan/handbuilt/*.py), each replacing its OSM extrusion. */
const HAND_BUILT_URLS = [new URL('../assets-src/floorplans/活動中心/activity-centre.source.json',import.meta.url).href, `${import.meta.env.BASE_URL}data/buildings/ma.json`, `${import.meta.env.BASE_URL}data/buildings/mb.json`];
const FACADES_URL = `${import.meta.env.BASE_URL}data/facades.json`;
const TRACED_URL = `${import.meta.env.BASE_URL}data/buildings/traced.json`;

/** The traced index cut down to `ids` (and the shell entrances of their OSM buildings). */
function onlyTraced(t: TracedIndex, ids: readonly string[]): TracedIndex {
  const buildings = t.buildings.filter((b) => ids.includes(b.id));
  const osm = new Set(buildings.flatMap((b) => b.osmIds.map(String)));
  return { buildings, entrances: Object.fromEntries(Object.entries(t.entrances).filter(([id]) => osm.has(id))) };
}

/** Day 1 lunch: a table in 學生餐廳 (the east wing since 2026-12-03, plan (77.5, 78.5)). */
const CAFETERIA_TABLE = { x: 161.39, z: 222.56 }; // 學生餐廳 hall, plan (53.3, 76.1)
const PROMO_STAND = { x: -34.8, z: -63.1 }; // on the brick corner in front of the 人文與科學學院 stone (使用者截圖圈的位置)
/** 聯誼: the covered plaza under the 36 週年校慶 banner between 學生活動中心 and 雲泰表演廳 (activityAtrium.ts). */
const MIXER_PLAZA = { x: 108.9, y: 1.125, z: 158.4 }; // y: the plaza's floor, over the B1 hall
/** 路跑道具: speed up or slow down (storyRuntime.raceItem). */
const RACE_ITEMS: ReadonlySet<ItemId> = new Set<ItemId>(['energyDrink', 'energyGel', 'bananaPeel', 'mysteryDrink', 'heavyShoes']);
const FOOD: ReadonlySet<ItemId> = new Set<ItemId>(['catFood', 'brunchSet', 'latte', 'waffle', 'friedRice', 'friedNoodles', 'dumplings', 'wontonSoup', 'sideDish', 'bread', 'bento', 'buffet', 'beefNoodles', 'plainNoodles', 'bubbleTea', 'soyMilk', 'onigiri', 'teaEgg', 'sportsDrink', 'cupNoodles', 'mineralWater', 'greenTea', 'cannedCoffee']);

/** Used up like food, but no meal: the story's 「吃點東西」 steps do not count them (使用者 2026-12-29). */
const USED_UP: ReadonlySet<ItemId> = new Set<ItemId>(['poop', 'condom']);

const ITEM_MESSAGES: Readonly<Record<ItemId, string>> = {
  poop: '嗯...意外的好吃', iceCube:'🧊 製冰機的冰塊', tissuePack:'隨身衛生紙', condom: '尺寸有點不合適......',
  bento: '排骨便當好吃！',
  buffet: '三菜一肉，吃飽了！',
  beefNoodles: '呼嚕呼嚕… 湯頭真濃！',
  plainNoodles: '暖暖的陽春麵。',
  bubbleTea: '珍珠好Q！',
  soyMilk: '冰豆漿，舒暢！',
  coopProof: '聽說畢業可以把錢退回來',
  formulaKey: '到雲科大方程式賽車隊辦公室，靠近賽車按 E 啟動。',
  studentCard: '📛 國立雲林科技大學 · 新鮮人',
  waterBottle: '咕嚕咕嚕… 補充水分！',
  bread: '吃了一個菠蘿麵包，元氣滿滿！',
  notebook: '今日待辦：探索校園、收集金幣、找到圖書館',
  campusMap: '',
  onigiri: '鮪魚飯糰，好吃！',
  teaEgg: '茶葉蛋香噴噴。',
  sportsDrink: '咕嚕咕嚕… 電解質補滿！',
  cupNoodles: '呼～宿舍泡麵的味道。',
  mineralWater: '咕嚕咕嚕… 透心涼！',
  greenTea: '無糖綠茶，清爽解膩。',
  cannedCoffee: '咖啡因上線，精神來了！',
  healthForm: '📋 新生健康資料表：記得交到健康中心',
  raceBib: '🎽 雲科路跑 參賽號碼布',
  lostCard: '🪪 別人的學生證，送到行政大樓或警衛室',
  teacherCard: '🪪 雲教授的教師執照：拿給學人宿舍柵欄機旁的警衛看',
  broom: '',
  mop: '',
  usbDrive: '🔌 阿凱的隨身碟：拿到校門口噴泉給他',
  catFood: '嘎吱嘎吱……貓飼料的味道……意外地不差？',
  keychain: '🔑 街宣活動送的雲科鑰匙圈',
  diploma: '🎓 新生第一週畢業證書——郭教授親手頒發的！',
  energyDrink: '', energyGel: '', bananaPeel: '', mysteryDrink: '', heavyShoes: '',
  brunchSet: '總匯三明治配薯餅，早午餐吃飽飽！',
  latte: '拿鐵香濃，精神來了！',
  waffle: '鬆餅好香，蜂蜜甜甜的。',
  friedRice: '粒粒分明的蛋炒飯，好吃！',
  friedNoodles: '什錦炒麵，鑊氣十足！',
  dumplings: '十顆水餃一下就吃光了。',
  wontonSoup: '餛飩湯暖暖的。',
  sideDish: '滷味小菜，越吃越涮嘴。',
};

/** Gameplay effect of using an inventory item (runs inside the fixed step via the command queue). */
function useItem(slot: number, api: GameApi): void {
  const stack = gameStore.getState().inventory[slot];
  if (!stack) return;
  if (stack.id === 'campusMap') {
    api.closeModal();
    api.toggleMap();
    return;
  }
  if (RACE_ITEMS.has(stack.id)) {
    // Speed items work any time (the race is where you find them).
    if (storyEvents.raceItem(stack.id)) actions.consumeItem(slot);
    return;
  }
  if (FOOD.has(stack.id) || USED_UP.has(stack.id)) actions.consumeItem(slot);
  actions.toast(ITEM_MESSAGES[stack.id]);
}

async function boot(): Promise<void> {
  const canvas = document.getElementById('game');
  const debugEl = document.getElementById('debug');
  const uiEl = document.getElementById('ui-root');
  if (!(canvas instanceof HTMLCanvasElement) || !debugEl || !uiEl) throw new Error('missing #game, #debug or #ui-root');

  // UI first, so the loading screen shows while physics / assets initialise.
  const lock = createPointerLock(canvas);
  const audio = createAudioBus();
  const fullscreen = createFullscreen(() => gameStore.getState().phase === 'playing');
  const api = createSession(lock, audio, fullscreen);
  const uiRoot = mountUI(uiEl, api);
  const removeHotkeys = installHotkeys(api, lock, fullscreen);

  const view = watchView(canvas);
  const stripColour = IOS ? createStripColour(canvas) : null;
  skipStillMatrices();
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, RENDER.maxPixelRatio) * gameStore.getState().settings.renderScale);
  renderer.setSize(viewWidth(), viewHeight(), false);
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.debug.checkShaderErrors = import.meta.env.DEV; // asking makes the game wait for each new shader
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;

  const scene = new Scene();
  // Phones and tablets have little memory: painted textures give their canvas back, and none is larger than a phone shows.
  if (LIGHT_VIEW) renderer.capabilities.maxTextureSize = Math.min(renderer.capabilities.maxTextureSize, 2048);
  const canvasSaver = LIGHT_VIEW ? createCanvasSaver(renderer, scene) : null;
  const camera = new PerspectiveCamera(CAMERA.baseFov, viewWidth() / viewHeight(), CAMERA.near, VIEW.far);
  const textureBudget = LIGHT_VIEW ? createTextureBudget(renderer, scene, camera) : null;

  const physics = await initPhysics();
  actions.setLoadProgress(0.25);
  const sceneResources = new ResourceTracker(physics);
  const palette = new ToonPalette(createToonRamp(sceneResources), sceneResources);
  const outline = createOutlineMaterial(sceneResources);
  // Its files come in while the campus is built.
  const assets = createAssetLoader(renderer);
  const playerResources = new ResourceTracker(physics);
  const modelLoad = loadCharacterModel(assets, PLAYER_MODEL_URL, palette, outline, playerResources).catch((err: unknown) => {
    console.warn(`[assets] ${PLAYER_MODEL_URL} failed to load, using the procedural mascot`, err);
    return null;
  }).finally(() => assets.dispose()); // the only model there is: its decoders' workers can go
  const campusRes = await fetch(CAMPUS_DATA_URL);
  if (!campusRes.ok) throw new Error(`${CAMPUS_DATA_URL}: HTTP ${campusRes.status} (run npm run campus:fetch)`);
  const campus = (await campusRes.json()) as CampusData;
  const svDir = new Vector3();
  bindStreetView({ origin: campus.origin, teleport: (x, z, label) => dispatch({ type: 'teleport', x, z, label }) });
  // The main gate's guardhouse is hand-built (campus/mainGate.ts), not extruded.
  const guardhouse = campus.buildings.find((b) => b.id === MAIN_GATE_GUARDHOUSE);
  if (guardhouse) guardhouse.replacedBy = 'mainGate';
  includeLongtanRoad(campus);
  divideLongtan(campus);
  sealBuildings(campus);
  applyBuildingFixes(campus);
  splitDormC(campus); // 學生宿舍C 北棟：4 層中段＋3 層兩翼
  copyDormCToD(campus); // 學生宿舍D：C 區三棟的外環鏡射過去（外觀由 dormCFacade.ts 同一套做）
  reshapeDormB(campus); // 學生宿舍B：照平面圖的外環、封起來（外觀由 dormCFacade.ts site 'B' 做）
  reshapeDormEF(campus); // 學生宿舍E.F：照平面圖的外環
  reshapeDormG(campus); // 學生宿舍G：照一樓平面圖的 T 字外環（入口、小車道由 dormG.ts 做）
  markReviewStand(campus); // 司令台：看台＋大屋頂＋面球場的平台，由 reviewStand.ts 手工做
  markSportsArea(campus); // 體育館（原本是 stadium 草地）、游泳館：外觀由 sportsArea.ts 手工做
  reshapeGuanyun(campus); // 觀雲閣：20 × 20 m 正方形底座，外觀由 guanyunTower.ts 手工做
  reshapeAdminQuad(campus); // 行政大樓、資訊中心、國際會議廳：主量體外框＋矮側棟（使用者 2026-12-26），外觀由 adminQuad.ts 做
  reshapeHumanities(campus); // 技職大樓、人科一館、人科二館：外框與外觀都由 humanitiesQuarter.ts 做（使用者 2026-12-27）
  reshapeDesign(campus); // 設計一、二、三館與中間的設計學院：外框與外觀都由 designQuarter.ts 做（使用者 2026-12-27）
  reshapeDormGLot(campus); // 宿舍 G 區後方停車場（使用者 2026-12-27）
  reshapeFuture(campus); // 未來學院、設計工坊、卡璐佶：外框與外觀都由 futureQuarter.ts 做（使用者 2026-12-27）
  markTennis(campus); // 網球場地標與進出路線
  reshapeRink(campus); // 溜冰場、南側門機車停車場（使用者 2026-12-27）
  reshapeBaseball(campus);
  reshapeResearch(campus); // 產學研大樓北棟、南棟、應用科技大樓：外框與外觀都由 researchQuarter.ts 做（使用者 2026-12-27）
  reshapeEngineering(campus); // 工程一館～六館：外框與外觀都由 engineeringQuarter.ts 做（使用者 2026-12-27）
  reshapeYunxu(campus); // 雲旭樓、營建材料檢測中心：外框與外觀都由 yunxuQuarter.ts 做（使用者 2026-12-27）
  reshapeCafeteria(campus); // 學生餐廳：外殼降成一層，二樓量體與外皮由 cafeteriaQuarter.ts 做（室內不動）
  reshapeLibraryQuarter(campus); // 圖書館、藝術中心外框照各層平面圖；雲泰北端的步道讓開新台階（使用者 2026-12-26）
  widenCampusRoads(campus);
  widenCentralAxis(campus);
  reshapeEastLot(campus); // 中山路龍潭路口的汽機車停車場（使用者 2026-12-27）
  reshapeStaff(campus); // 學人宿舍、誠敬幼兒園、四維路警衛室、公寓、潔綠創新園區、招待所：staffQuarter.ts（使用者 2026-12-27）
  streetscapeFixes(campus);
  relayDesignRoad(campus); // 設計學院前南北路：路、停車格、兩側人行道重排（使用者 2026-12-22），地圖和導航跟著改
  relayActivityWalks(campus); // 活動中心前：灰石磚、紅石磚兩條走道和兩條斑馬線（使用者 2026-12-25）
  reshapeDormLawnPath(campus); // C、G 之間草地上的小徑改成平順的窄水泥路
  widenLawnRoads(campus); // 管院南邊大草地兩側的北環路、龍潭路往草地側加寬
  turnMgmtCollege(campus); // 管院轉正 2°（使用者 2026-12-10），道路不動
  addMgmtKerbWalk(campus); // 北環路北路緣旁新人行道（使用者 2026-12-10）
  relayLongtanJunction(campus); // 技職大樓旁的龍潭路口（使用者 2026-12-22）
  relayMgmtCorner(campus); // 管院西南角彎道修順、拿掉兩段短路（使用者 2026-12-27）
  tidyCrossings(campus); // 車道上的磁磚、重疊的斑馬線拿掉（使用者 2026-12-28）
  relayGateRoads(campus); // 大門依街景重做：前庭底下的車道、步道改接（使用者 2026-12-28）
  campus.parking = [...SCOOTER_LOTS.map((l) => ({ name: l.name, ring: l.ring })), { name: DORM_G_LOT, ring: dormGLotRing() }, { name: RINK_LOT, ring: rinkLotRing() }];
  campus.water = PONDS.map((p) => ({ name: p.name, ring: p.ring })); // before the map is drawn: it is drawn once
  actions.setMapData(campus);
  const librarySrc = await loadBuildingSource(LIBRARY_URL);
  const handBuiltSrcs = await Promise.all(HAND_BUILT_URLS.map((url) => loadBuildingSource(url)));
  // 管理學院中庭: the sunken garden cuts the ground open; no trees anywhere in the courtyard.
  const activityPlan=handBuiltSrcs.find(s=>s.id==='activity-centre')!;
  const lakeBank=activityLakeBank(activityPlan);
  const mbSrc = handBuiltSrcs.find((s) => s.id === 'mb');
  const maSrc = handBuiltSrcs.find((s) => s.id === 'ma');
  const court = mbSrc ? courtPit(mbSrc, maSrc) : null; // 雲鄉、圓劇場、下沉穿廊、雕像中庭與護城河一起挖開
  // Footpaths OSM runs across ground the court sinks (the lawn path north of 雲鄉's bridge, 使用者 2026-12-18): cut out
  // the stretches inside it, so none floats over the low ground.
  if (court) {
    const kept: typeof campus.roads = [];
    for (const r of campus.roads) {
      if (r.kind !== 'walkway') { kept.push(r); continue; }
      let run: number[] = [], edge = false;
      // A stub left between the court's edge and the next bend (under 3 m) goes too: it would be a lone slab
      // in the way (使用者 2026-12-19：管理學院牌子旁那塊磁磚).
      const flush = (): void => {
        let len = 0;
        for (let k = 2; k + 1 < run.length; k += 2) len += Math.hypot(run[k]! - run[k - 2]!, run[k + 1]! - run[k - 1]!);
        if (run.length >= 4 && !(edge && len < 3)) kept.push({ ...r, points: run });
        run = []; edge = false;
      };
      for (let i = 0; i + 1 < r.points.length; i += 2) {
        const x = r.points[i]!, z = r.points[i + 1]!, inNow = court.contains(x, z);
        if (i > 0) {
          const px = r.points[i - 2]!, pz = r.points[i - 1]!, inPrev = court.contains(px, pz);
          if (inPrev !== inNow) { // the edge: halve the step until it is found to 5 cm
            let lo = 0, hi = 1;
            while ((hi - lo) * Math.hypot(x - px, z - pz) > 0.05) { const m = (lo + hi) / 2; if (court.contains(px + (x - px) * m, pz + (z - pz) * m) === inPrev) lo = m; else hi = m; }
            const t = inPrev ? hi : lo, ex = px + (x - px) * t, ez = pz + (z - pz) * t;
            edge = true;
            if (inPrev) run.push(ex, ez); else { run.push(ex, ez); flush(); }
          }
        }
        if (!inNow) run.push(x, z);
      }
      flush();
    }
    campus.roads = kept;
  }
  if (maSrc) shiftMgmt1North(campus, maSrc); // 管一北翼往北移，門對齊雲鄉的橋（使用者 2026-12-17）
  if (mbSrc) { // 雲鄉（管院中庭北側的自修玻璃屋）：只在地圖、搜尋、區域提示出現，模型由 mgmtCourtyard 做
    campus.buildings.push(yunxiangMark(mbSrc));
    trimMgmt3South(campus, mgmt3SouthLine(mbSrc)); // 管理三館南牆貼齊雲鄉後方下沉廣場的北牆（跟著雲鄉轉正）
    reshapeMgmt3(campus); // 管理三館照衛星圖＋街景修正外框、切成北高南低三條（6／5／4 層）
    actions.setMapData({ ...campus });
  }
  // 學生宿舍 C / D 之間的下沉中庭: also cut into the ground.
  const dormPit = dormCourtPit();
  const lowGround = sunkenGrounds(mbSrc ? [mbForecourtRing(mbSrc)] : []); // 圖書館與雲泰之間的低窪草坪、易習堂下沉通道（使用者 2026-12-27）、管二大廳門口台階前（2027-01-02）
  const gPit = dormGPit(); // 學生宿舍G 南側往地下室的小車道
  for (const src of handBuiltSrcs) {
    for (const b of campus.buildings) if (b.name && src.osmReplaces.includes(b.name)) b.replacedBy = src.id;
  }
  // Facade styles / photo atlases are optional: without them every building uses the default style.
  void fetch(`${import.meta.env.BASE_URL}data/occluders.json`).then((r) => (r.ok ? (r.json() as Promise<OccluderGroup[]>) : [])).then(setOccluders).catch(() => undefined); // without them more is drawn, that is all
  const facades = await fetch(FACADES_URL)
    .then((r) => (r.ok ? (r.json() as Promise<FacadeData>) : undefined))
    .catch(() => undefined);
  // Plan-traced interiors (scripts/floorplan/trace.py) and the shell door gaps they need.
  const traced = FLOORPLAN_INTERIORS || FLOORPLAN_INTERIOR_IDS.length
    ? await fetch(TRACED_URL)
        .then((r) => (r.ok ? (r.json() as Promise<TracedIndex>) : undefined))
        .then((t) => (t && !FLOORPLAN_INTERIORS ? onlyTraced(t, FLOORPLAN_INTERIOR_IDS) : t))
        .catch(() => undefined)
    : undefined;
  remapSplitTraced(traced, campus);
  const keepClear = [...cafeteriaClearings(), ...humanitiesClearings(), ...designClearings(), ...futureClearings(), ...researchClearings(), ...engineeringClearings(), ...yunxuClearings(), ...eastLotClearings(), ...staffClearings(), ...mgmtCornerGround(), ...rinkClearings(), ...baseballClearings(), ...dormGLotClearings(), ...libraryQuarterClearings(), ...buildingFootprintRings(librarySrc), ...handBuiltSrcs.flatMap(buildingFootprintRings), ...handBuiltSrcs.flatMap(buildingGroundHoles), ...gateTreeExclusions(), ...SCOOTER_LOTS.map((l) => l.ring), ...(court ? [court.treeFree, court.walkwayFree, court.yunxiangFree] : []), ...handBuiltSrcs.filter((s) => s.id === 'ma').map(entranceTreeFree), mgmtFrontageTreeFree(), ...yuntayTreeFree(), ...dormTreeFree(), ...dormCFacadeTreeFree(campus), dormPit.treeFree, ...dormYardClearings(), ...dormPavingClearings(), ...dormCPlantsClearings(), ...dormLawnPathClearings(), ...dormCJunctionClearings(), ...humanitiesCornerClearings(), ...adminQuadClearings(), ...designRoadClearings(), ...activityWalkClearings(), ...longtanJunctionClearings(), ...mdTreeFree(), ...grassParkingClearings(campus), ...constructionTreeFree(campus), ...dormGTreeFree(), ...reviewStandTreeFree(campus), ...sportsAreaClearings(campus), lakeBank.hole, lakeBank.farRing, ...PONDS.slice(1).map((p) => p.ring), [157.43, 235.45, 168.81, 233.24, 169.86, 238.64, 158.48, 240.85] /* 學生餐廳 entrance steps */];
  const env = createCampusWorld(scene, physics, renderer, campus, sceneResources, {
    treeExclusions: keepClear,
    groundHoles: [...handBuiltSrcs.flatMap(buildingGroundHoles), ...(court?.rings ?? []), dormPit.ring, gPit.ring, ...lowGround.rings, lakeBank.hole, lakeBank.farRing, PONDS[1]!.ring],
    facades,
    entrances: traced?.entrances,
  });
  const mound = createMound(scene, physics, sceneResources, env.materials.ground); // 產學研、應用科技大樓、棒球場一帶的隆起（使用者 2026-12-27）
  const library = createHandBuiltBuilding(librarySrc, scene, physics, renderer, env.materials, sceneResources, {
    facadeStyle: facadeStyleOf(facades, campus, librarySrc.osmReplaces[0] ?? librarySrc.name),
    closed: true, // 使用者 2026-12-16：圖書館內部移除，只留外觀
    interiorOnly: true, // 外觀由 campus/libraryQuarter.ts 做（使用者 2026-12-26）
  });
  const constructionAreas = constructionSites(campus); // behind a 施工圍籬: nobody may end up in there
  // Respawn point: one chosen on the map (saved per browser), else the game's start (the dorm room, below).
  const spawnPoint = (): { x: number; y: number; z: number; facing: number } => {
    const custom = gameStore.getState().customSpawn;
    if (!custom) return startPoint();
    const site = constructionAreas.find((r) => inRing(custom.x, custom.z, r));
    return { ...custom, ...(site ? outsideRing(site, custom.x, custom.z) : {}), y: moundAt(custom.x, custom.z) };
  };
  // Every other campus building: generated interiors streamed in near the player.
  const interiors = createInteriorManager(scene, physics, renderer, env.materials, campus, facades, sceneResources, traced);
  const handBuilt = handBuiltSrcs.map((src) => createHandBuiltBuilding(src, scene, physics, renderer, env.materials, sceneResources, {
    facadeStyle: facadeStyleOf(facades, campus, src.osmReplaces[0] ?? src.name),
  }));
  // 學生宿舍C 的一戶寢室（buildings/dormCUnit.ts，中段 2 樓 C3 正上方）: entered through the black curtain in the C3 door, left with 「離開宿舍」.
  const unit = dormCUnit(campus);
  const lobbyDoor = dormCLobbyDoor(campus);
  const unitBuilding = unit ? createHandBuiltBuilding(unit.source, scene, physics, renderer, env.materials, sceneResources, {
    facadeStyle: facadeStyleOf(facades, campus, '學生宿舍C'),
  }) : null;
  if (unitBuilding && unit && lobbyDoor) {
    handBuilt.push(unitBuilding);
    unitBuilding.interactables.push(
      // 進去不用按 E：C3 大門裡那片黑幕，走進去就到戶廳（使用者 2026-12-03，見下面 dormUnitTravel / 每幀的 curtain 判斷）。
      (() => { const [x, z] = unitBuilding.planToWorld(unit.leave[0], unit.leave[1]); return { id: 'dormC-unit:leave', prompt: '按 E 離開宿舍', x, y: DORM_C_UNIT_FLOOR, z, radius: 1.0 }; })(),
      // Bedroom doors don't open: E at one walks you through (使用者：門不要做開關，靠近門按 E 進入房間).
      // The bedrooms are a building of their own (underground): E at a door on the flat's corridor takes you in, E inside by
      // its door takes you back (使用者：寢室挪到 C3 任何一處，靠近房門按 E 直接傳送到寢室內).
      ...unit.roomDoors.flatMap((d, i) => {
        const [ix, iz] = unitBuilding.planToWorld(d.at[0] + d.out[0] * 0.7, d.at[1] + d.out[1] * 0.7);
        const [ox, oz] = unitBuilding.planToWorld(d.inside[0], d.inside[1] - 0.7);
        return [
          { id: `dormC-room:in:${i}`, prompt: d.name === MY_ROOM.label ? `按 E 進入你的寢室 ${MY_ROOM.number}` : `按 E 進入${d.name}`, x: ix, y: DORM_C_UNIT_FLOOR, z: iz, radius: 0.9 },
          { id: `dormC-room:out:${i}`, prompt: `按 E 離開${d.name}`, x: ox, y: DORM_C_ROOMS_FLOOR, z: oz, radius: 0.9 },
        ];
      }),
      // Your room's wardrobe (寢室 4, door-end wardrobes): changing clothes any time from Day 2.
      (() => {
        const q = DORM_C_ROOMS[Number(MY_ROOM.label.replace(/\D/g, '')) - 1] ?? DORM_C_ROOMS[3]!;
        const [x, z] = unitBuilding.planToWorld((q[0] + q[2]) / 2, q[1] + 5.6);
        return { id: 'dormC-wardrobe', prompt: '按 E 打開衣櫃', x, y: DORM_C_ROOMS_FLOOR, z, radius: 1.3 };
      })(),
    );
  }
  const roomsBuilding = unit ? createHandBuiltBuilding(unit.rooms, scene, physics, renderer, env.materials, sceneResources, {
    facadeStyle: facadeStyleOf(facades, campus, '學生宿舍C'),
  }) : null;
  if (roomsBuilding) handBuilt.push(roomsBuilding);
  // The bedrooms' loft beds (modelled in the decor, not generated furniture): seats for lying down and the story's wake-up.
  // Getting on and off one happens at the foot of its ladder (使用者：上床下床改為靠近樓梯): `dormBedLadder`.
  const dormBedLadder = new Map<Seat, { x: number; y: number; z: number }>();
  const dormBeds: Seat[] = unit && unitBuilding ? dormCRoomBeds().map((b) => {
    const [x, z] = unitBuilding.planToWorld(b.at[0], b.at[1]);
    const st: Seat = { kind: 'bed', x, y: DORM_C_ROOMS_FLOOR + DORM_C_LOFT_TOP, z, base: DORM_C_ROOMS_FLOOR, yaw: unitBuilding.planFacing(b.head), building: unit.rooms.name, room: `寢室 ${b.room + 1}` };
    const [lx, lz] = unitBuilding.planToWorld(b.ladder[0], b.ladder[1]);
    dormBedLadder.set(st, { x: lx, y: DORM_C_ROOMS_FLOOR, z: lz });
    return st;
  }) : [];
  const unitDecor = unit && unitBuilding ? createDormCUnitDecor(scene, physics, sceneResources, unit) : null;
  // 2F sky bridge 管理二館 → 管理一館: from the door at the north end of MB's east wing to MA's west corridor end.
  const byId = (id: string): HandBuiltBuilding | undefined => handBuilt.find((b) => b.source.id === id);
  const activity = byId('activity-centre');
  const ma = byId('ma'), mb = byId('mb');
  const skyBridge = ma && mb ? createSkyBridge(scene, physics, sceneResources, { building: mb, at: [50.45, 7.3], mosaicSetback: 7.17, mosaicOffset: 2.95 }, { building: ma, at: [72, 12.5], sideDoors: [[74.25, 11]] }, 3.6, court ? (x, z) => (court.contains(x, z) ? COURT_LOW : 0) : undefined) : null;
  const mgmtFeatures = createMgmtFeatures(scene, physics, sceneResources, ma);
  // The path under the sky bridge (使用者 2026-12-05 街景): flat grey pavers with trench grates and kerbs, lawns, hedges, trees, a globe lamp.
  const mgmtSteps = createMgmtPathSteps(scene, physics, sceneResources, env.materials);
  const mgmtEntrance = createMgmtEntrance(scene, physics, sceneResources, ma);
  // 管一、管二前的有屋頂腳踏車棚（使用者 2026-12-10）。
  const maSheds = ma ? createBikeSheds(scene, physics, sceneResources, ma, MA_SHED_SITES, MA_SHED_DEPTH, 'ma-bike-sheds') : null;
  const mbSheds = createBikeSheds(scene, physics, sceneResources, MB_SHED_FRAME, MB_SHED_SITES, MB_SHED_DEPTH, 'mb-bike-sheds');
  // 北環路兩側人行道抬高 10 cm（使用者 2026-12-10）。
  const raisedWalks = createMgmtRaisedWalks(scene, physics, campus, sceneResources, env.materials.walkway);
  // 車棚前草帶種一排樹（使用者 2026-12-10）。
  const shedTrees = createMgmtShedTrees(scene, sceneResources, env.materials);
  // 管理一館 工具室 (every floor): a broom and a mop to pick up, a bucket.
  const toolProps = (() => {
    const spots: ToolSpot[] = [];
    const buckets: { x: number; y: number; z: number }[] = [];
    if (ma) {
      const lean = ma.planFacing([0, -1]);
      for (const [e, x0] of [[0, 63.8], [3.6, 63.8], [7.2, 64.5]] as const) {
        const at = (px: number, py: number): [number, number] => ma.planToWorld(px, py);
        const [bx, bz] = at(x0 + 0.45, 0.35), [mx, mz] = at(x0 + 0.9, 0.35), [kx, kz] = at(x0 + 1.5, 0.45);
        spots.push({ x: bx, y: e + 0.08, z: bz, yaw: lean, tool: 'broom' }, { x: mx, y: e + 0.08, z: mz, yaw: lean, tool: 'mop' });
        buckets.push({ x: kx, y: e + 0.08, z: kz });
      }
    }
    return createToolProps(scene, sceneResources, spots, buckets);
  })();
  addActivityEntrance(scene, sceneResources);
  addHealingGarden(scene,physics,sceneResources,activityPlan,lakeBank);
  addFormulaWorkshop(scene, physics, sceneResources, activityPlan, B1_FLOOR);
  const measureMascot=addActivityAtrium(scene, sceneResources, lakeBank.pavingEdge);
  if(activity){
    for(const {start,end,dir,bottom,doorX,exit} of forecourtStairs){
      const px=end-dir*.9, pz=(forecourt.near+forecourt.far)/2;
      const index=activity.stairPortals.length;
      activity.stairPortals.push({at:[px,bottom,pz],to:[doorX,stairLevels[0]+.1,hallGlazing.z-1],
        facing:[0,-1],up:false,level:'B1'});
      const [x,z]=activity.planToWorld(px,pz);
      activity.interactables.push({id:'activity-centre:stairs:'+index,x,z,y:bottom,
        radius:1.72,prompt:'按 E 前往 B1 '+exit+' 自動門'});

      const doorZ=hallGlazing.z-.25;
      const [bx,bz]=activity.planToWorld(doorX,doorZ);
      activity.stairPortals.push({at:[doorX,stairLevels[0],doorZ],
        to:[start-dir*.8,forecourt.top+.05,(forecourt.guardEnd+forecourt.far)/2],
        facing:[0,-1],up:true,level:'1F'});
      activity.interactables.push({id:'activity-centre:stairs:'+(index+1),x:bx,z:bz,y:stairLevels[0],
        radius:1.45,prompt:'按 E 返回 1F 花台旁樓梯口'});
    }
    const landings = [
      {level:'B1',x:basementLift.wallX+.85,y:stairLevels[0],z:basementLift.z},
      {level:'1F',x:60.95,y:healthCenter.floor,z:19.90},
    ] as const;
    for(const [from,to] of [[landings[0],landings[1]],[landings[1],landings[0]]] as const){
      const index=activity.stairPortals.length;
      activity.stairPortals.push({at:[from.x,from.y,from.z],to:[to.x,to.y,to.z],
        facing:[1,0],up:to.y>from.y,level:to.level});
      const [x,z]=activity.planToWorld(from.x,from.z);
      activity.interactables.push({id:'activity-centre:stairs:'+index,x,z,y:from.y,
        radius:1.15,prompt:'按 E 搭電梯到 '+to.level});
    }
    const [x,z]=activity.planToWorld(healthCenter.scaleX,healthCenter.scaleZ);
    for(const [id,z,prompt] of [['ice',27.66,'按 E 取冰塊'],['tissue',26.63,'按 E 購買衛生紙'],['condoms',22.82,'按 E 購買保險套']] as const){
      const [wx,wz]=activity.planToWorld(60.70,z);
      activity.interactables.push({id:'activity-centre:A6:'+id,x:wx,z:wz,y:healthCenter.floor,radius:1.05,prompt});
    }
    activity.interactables.push({id:healthCenter.scaleId,prompt:'按 E 量身高體重',x,z,y:healthCenter.floor,radius:1.25});
  }
  addActivityCorner(scene, sceneResources);
  const yuntayExterior = createYuntayExterior(scene, physics, sceneResources);
  const mdExterior = createMdExterior(scene, physics, sceneResources, court ? (x, z) => court.contains(x, z) : undefined); // 管理三館外觀（MD周圍 截圖＋街景＋衛星圖）
  const dormFeatures = createDormFeatures(scene, physics, campus, sceneResources, env.materials);
  const dormCFacade = createDormCFacade(scene, physics, campus, sceneResources);
  const dormDFacade = createDormCFacade(scene, physics, campus, sceneResources, 'D'); // 學生宿舍D：C 區外觀鏡射過去
  const dormBFacade = createDormCFacade(scene, physics, campus, sceneResources, 'B'); // 學生宿舍B：D 區同一套風格
  const dormCourtyard = createDormCourtyard(scene, physics, sceneResources);
  const dormYard = createDormYard(scene, physics, campus, sceneResources);
  const dormPaving = createDormPaving(scene, campus, sceneResources); // 宿舍區步道換成宿服中心前的鋪面
  const dormCJunction = createDormCJunction(scene, physics, sceneResources, env.materials.road); // C 東側路口（往橋／往 G）
  const humanitiesCorner = createHumanitiesCorner(scene, physics, sceneResources, env.materials, campusTreeGeometry()); // 人科一館轉角（龍潭路口）
  const adminQuad = createAdminQuad(scene, physics, sceneResources, env.materials, campusTreeGeometry()); // 行政大樓、資訊中心、國際會議廳與廣場
  const designRoad = createDesignRoad(scene, physics, sceneResources, env.materials, campusTreeGeometry()); // 設計學院前南北路
  const activityWalks = createActivityWalks(scene, physics, sceneResources, env.materials, campusTreeGeometry()); // 活動中心前的四條帶
  const longtanJunction = createLongtanJunction(scene, physics, sceneResources, env.materials, campusTreeGeometry()); // 龍潭路口
  const mgmtCorner = createMgmtCorner(scene, physics, sceneResources, env.materials); // 管院西南角彎道
  const roadDrains = createRoadDrains(scene, campus, sceneResources, [...mgmtCornerGround(), ...longtanJunctionGround(), ...dormCJunctionGround(), ...humanitiesCornerGround(), ...bridgeGround()]); // 全校園馬路的側溝、格柵、緣石
  const dormCPlants = createDormCPlants(scene, physics, sceneResources, env.materials); // C 中庭的樹與花
  const dormLawnPath = createDormLawnPath(scene, physics, sceneResources, env.materials, campusTreeGeometry()); // C、G 之間的小徑與棕櫚
  const grassParking = createGrassParking(scene, physics, campus, sceneResources); // 管院外面小路兩側的植草磚停車格
  const humanitiesQuarter = createHumanitiesQuarter(scene, physics, sceneResources, env.materials, campusTreeGeometry()); // 技職大樓、人科一館、人科二館與四周
  const designQuarter = createDesignQuarter(scene, physics, sceneResources, env.materials, campusTreeGeometry()); // 設計一、二、三館與四周
  const dormGLot = createDormGLot(scene, physics, sceneResources, env.materials, campusTreeGeometry()); // 宿舍 G 區後方停車場
  const futureQuarter = createFutureQuarter(scene, physics, sceneResources, env.materials, campusTreeGeometry()); // 未來學院、設計工坊、卡璐佶與荷花池四周
  const rinkQuarter = createRinkQuarter(scene, physics, sceneResources, env.materials, campusTreeGeometry()); // 溜冰場、南側門機車停車場
  const baseballField = createBaseballField(scene, physics, sceneResources, env.materials, campusTreeGeometry()); // 棒球場
  const researchQuarter = createResearchQuarter(scene, physics, sceneResources, env.materials, campusTreeGeometry()); // 產學研大樓、應用科技大樓與四周
  const engineeringQuarter = createEngineeringQuarter(scene, physics, sceneResources, env.materials, campusTreeGeometry()); // 工程一館～六館與四周
  const yunxuQuarter = createYunxuQuarter(scene, physics, sceneResources, env.materials, campusTreeGeometry()); // 雲旭樓、營建材料檢測中心與四周
  const staffQuarter = createStaffQuarter(scene, physics, sceneResources, campus, env.materials, campusTreeGeometry()); // 學人宿舍一帶
  const eastLot = createEastLot(scene, physics, sceneResources, env.materials, campusTreeGeometry()); // 中山路龍潭路口停車場
  const libraryQuarter = createLibraryQuarter(scene, physics, sceneResources, env.materials, campusTreeGeometry()); // 圖書館、藝術中心、雲泰表演廳直牆與四周
  const cafeteriaQuarter = createCafeteriaQuarter(scene, physics, sceneResources, campus, env.materials, campusTreeGeometry(), lakeBank); // 學生餐廳外觀與四周
  const constructionFence = createConstructionFence(scene, physics, campus, sceneResources); // 學生宿舍E.F 施工中
  const clerkPos=activity?.planToWorld(cooperativeStorefront.clerkX,cooperativeStorefront.clerkZ);
  const cooperativeClerk=clerkPos?{x:clerkPos[0],z:clerkPos[1],y:cooperativeEntrance.base}:null;
  if (activity && cooperativeClerk) {
    const [x,z] = activity.planToWorld(cooperativeStorefront.clerkX,21.08);
    activity.interactables.push({id:'activity-centre:cooperative', x,z,y:cooperativeClerk.y,
      radius:1.95, prompt:'按 E 與田大哥交易'});
  }
  const hilife = activity ? createHilifeStore(scene, physics, activity, sceneResources) : null;
  const ponds = createPonds(scene, physics, sceneResources, lakeBank);
  const mgmtCourtyard = mb ? createMgmtCourtyard(scene, physics, sceneResources, mb, ma?.planToWorld(63.25, 46.75 + MA_NORTH_SHIFT), ma ? (x, y) => ma.planToWorld(x, y) : undefined) : null;
  const maOffice = ma ? createMaOffice(scene, physics, sceneResources, ma) : null;
  const mbLobby = mb ? createMbLobby(scene, physics, sceneResources, mb) : null;
  const mbForecourt = mb ? createMbForecourt(scene, physics, sceneResources, mb, env.materials) : null;

  // Sensor sliding doors: plan exits of the hand-built buildings, and the shell entrance of every
  // building with a generated interior (the same entrance the campus chunks leave open).
  const doorSpecs: DoorSpec[] = [];
  for (const b of handBuilt) {
    for (const level of b.source.levels) for (const o of b.source.floors[level.id]?.openings ?? []) {
      if (!o.automatic && (o.kind !== 'exit' || level.elevation !== 0)) continue;
      const [ax, az] = b.planToWorld(o.a[0], o.a[1]), [bx, bz] = b.planToWorld(o.b[0], o.b[1]);
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 0.8) continue;
      doorSpecs.push({ x: (ax + bx) / 2, z: (az + bz) / 2, ux: (bx - ax) / len, uz: (bz - az) / len, width: len, height: o.leafHeight ?? 2.35, lettering: b.source.id === 'activity-centre' ? (o.label === lakesideEntrances.label ? 'lakeside' : o.label === 'A12出口' ? 'activity' : o.label === '員生消費合作社 B131' ? 'cooperative' : undefined) : undefined, ...(level.elevation ? { baseY: level.elevation } : {}), ...(o.frame === 'dark' ? { dark: true } : {}), ...(o.leaves ? { leaves: o.leaves } : {}), ...(o.leaves === 'push' ? { swing: -1 as const } : {}) });
    }
  }
  for (const b of campus.buildings) {
    if (!hasInterior(b)) continue;
    const photoEdges = new Set((facades?.photos[String(b.id)]?.edges ?? []).map((e) => e.edge));
    // Listed in the traced index (even with no doors): its doors are the plan's, no fallback door.
    const listed = traced?.entrances[String(b.id)];
    const e = listed ? listed[0] : buildingEntrance(b, campus.roads, photoEdges);
    if (!e || b.id === CAFETERIA_ID) continue; // 學生餐廳只有兩個敞開的穿廊口，沒有門扇
    const r = b.outer, n = r.length / 2, j = (e.edge + 1) % n;
    const dx = r[j * 2]! - r[e.edge * 2]!, dz = r[j * 2 + 1]! - r[e.edge * 2 + 1]!, len = Math.hypot(dx, dz);
    const ux = dx / len, uz = dz / len, inx = -uz, inz = ux; // rings are CCW: (−dz, dx) points into the building
    doorSpecs.push({
      x: r[e.edge * 2]! + ux * e.along - inx * -SHELL_WALL / 2, z: r[e.edge * 2 + 1]! + uz * e.along - inz * -SHELL_WALL / 2,
      ux, uz, width: DOOR_WIDTH, height: DOOR_HEIGHT - 0.05, ...(listed?.[0]?.shut ? { shut: true } : {}), ...(moundAt(r[e.edge * 2]!, r[e.edge * 2 + 1]!) ? { baseY: moundAt(r[e.edge * 2]!, r[e.edge * 2 + 1]!) } : {}),
    });
  }
  // 管理一館 1F／2F 迴廊雙開門（mgmtFeatures.ts 的門框，plan x 72、y 11.36–13.64）：門扇是對開門（鉸鏈在兩側），靠近才拉開、關著擋人。
  if (ma) {
    const [ax, az] = ma.planToWorld(72, 11.36), [bx, bz] = ma.planToWorld(72, 13.64);
    const len = Math.hypot(bx - ax, bz - az);
    for (const baseY of [0, 3.6]) {
      doorSpecs.push({ x: (ax + bx) / 2, z: (az + bz) / 2, ux: (bx - ax) / len, uz: (bz - az) / len, width: len, height: 2.25, dark: true, swing: 1, ...(baseY ? { baseY } : {}) }); // hinged leaves that swing open, not sliders
    }
  }
  // 管一 2F 走廊東端的黑框雙開門（使用者 2026-12-16 街景照紅框）：plan x 62、y 45.9–47.6，外面是冷氣架平台（mgmtFeatures.ts）。
  if (ma) {
    const [ax, az] = ma.planToWorld(62, 45.9 + MA_NORTH_SHIFT), [bx, bz] = ma.planToWorld(62, 47.6 + MA_NORTH_SHIFT);
    const len = Math.hypot(bx - ax, bz - az);
    doorSpecs.push({ x: (ax + bx) / 2, z: (az + bz) / 2, ux: (bx - ax) / len, uz: (bz - az) / len, width: len, height: 2.25, dark: true, swing: 1, baseY: 3.6 });
  }
  // 管一 1F 樓梯 B 前、黑框玻璃牆最右邊的電動門（使用者 2026-12-22 照片）：單扇，從穿廊看往右收進轉角柱。
  if (ma) {
    const [ax, az] = ma.planToWorld(STAIR_DOOR.x, STAIR_DOOR.y0), [bx, bz] = ma.planToWorld(STAIR_DOOR.x, STAIR_DOOR.y1);
    const len = Math.hypot(bx - ax, bz - az);
    doorSpecs.push({ x: (ax + bx) / 2, z: (az + bz) / 2, ux: (bx - ax) / len, uz: (bz - az) / len, width: len, height: 2.36, dark: true, slide: -1 });
  }
  if (mgmtCourtyard) doorSpecs.push(...mgmtCourtyard.doors); // 雲鄉's front door (使用者 2026-12-19：感應門)
  mound.lift();
  const autoDoors = createAutoDoors(scene, physics, sceneResources, doorSpecs);
  mound.skip();
  // Asked for many times a frame: a new list only when an interior has streamed in or out.
  let allBuildings: readonly HandBuiltBuilding[] = [], allRevision = -1;
  const buildings = (): readonly HandBuiltBuilding[] => {
    if (allRevision !== interiors.revision) {
      allRevision = interiors.revision;
      allBuildings = [...handBuilt, ...interiors.active];
    }
    return allBuildings;
  };
  const buildingById = (id: string): HandBuiltBuilding | undefined => buildings().find((b) => b.source.id === id);
  // A new game starts in 學生宿舍C 寢室 4 (使用者：最右邊那間寢室設為遊戲出生點), just inside its door facing the window;
  // the dorm C courtyard if the flat isn't there. A custom point only applies to respawning.
  const startPoint = (): { x: number; y: number; z: number; facing: number } => {
    const d = unit && unitBuilding ? unit.roomDoors.find((r) => r.name === '寢室 4') : undefined;
    if (!d || !unitBuilding) return { x: campus.spawn.x, y: 0, z: campus.spawn.z, facing: campus.spawn.facing };
    const [x, z] = unitBuilding.planToWorld(d.inside[0], d.inside[1] - 1.7);
    return { x, y: DORM_C_ROOMS_FLOOR, z, facing: unitBuilding.planFacing([0, -1]) };
  };
  const spawn = startPoint();
  for (const b of handBuilt) b.update(spawn.x, spawn.y, spawn.z); // the room's walls and floor before the player lands
  await env.loadAround(spawn.x, spawn.z, (f) => actions.setLoadProgress(0.25 + f * 0.25));
  physics.step(); // build the query pipeline before the first shape/ray casts
  actions.setLoadProgress(0.5);

  const world = createWorld();
  const input = createInput(canvas);
  // Phones and tablets: no pointer lock; the on-screen controls drive the input.
  bindTouchInput(input);
  if (isTouchDevice()) actions.setLookMode('drag');
  const coins = createCoinSystem(world, scene, sceneResources, campusCoinSpots(campus));
  const controller = createCharacterControllerSystem(physics, input);
  const model: CharacterModel = (await modelLoad) ?? buildProceduralCharacter(palette, outline, playerResources);
  actions.setLoadProgress(0.95);
  const player = spawnPlayer(world, scene, physics, model, playerResources, spawn, spawn.facing);
  const eid = player.eid;
  const rig = createThirdPersonCamera(camera, physics);
  const phoneCam = createPhoneCamera(scene, renderer, camera, sceneResources);
  let inCameraMode = false;
  const feet = new Vector3();
  const playground = createPlayground(scene, physics, campus, sceneResources);
  actions.setRaceStart(playground?.startSpot ?? null);
  const courts = createCourts(scene, physics, campus, sceneResources);
  // Ball games on the courts and pitch, plus 跳遠 / 鉛球 / 棒球打擊 at the field events (fieldGames.ts).
  const sports = combineGames(createSportsGames(scene, sceneResources, courts, playground?.pitch ?? null), createFieldGames(scene, sceneResources, fieldEventSites(campus)));
  mound.skip(); // coins, player, ball games
  const mainGate = createMainGate(scene, physics, campus, sceneResources);
  const guanyun = createGuanyunTower(scene, physics, campus, sceneResources);
  const reviewStand = createReviewStand(scene, physics, campus, sceneResources);
  const sportsArea = createSportsArea(scene, physics, campus, sceneResources, env.materials); // 體育館、游泳館、東看台、球場周邊
  const dormG = createDormG(scene, physics, campus, sceneResources);
  const onBlockWall = createBlockWallZone(campus);
  const staffGap = staffGateZone(campus);
  addBoundaryZone(scene, campus, sceneResources, (x, z) => inGateZone(x, z) || onBlockWall(x, z) || staffGap(x, z));
  const blockWalls = createBlockWalls(scene, physics, campus, sceneResources, staffGap);
  const scooterLots = createScooterLots(scene, physics, campus, sceneResources);
  const longtanSidewalks = createLongtanSidewalks(scene, physics, campus, sceneResources, [...humanitiesCornerGround(), ...longtanJunctionGround()]);
  const streetscape = createStreetscape(scene, physics, campus, sceneResources, keepClear);
  const staffGates = createStaffGates(scene, physics, sceneResources); // 學人宿舍兩個出口：只出不進（使用者 2026-12-27）
  const staffGuard = createStaffGuard(scene, sceneResources, ma); // 藍色椅子上的教師執照、柵欄機旁的警衛（使用者 2026-12-29）
  let shownLicense = false, turnedAway = false;
  const talkToGuard = (): void => {
    shownLicense = actions.hasItem('teacherCard');
    storyEvents.staffGuard(staffGuard.lines(shownLicense));
  };
  storyEvents.staffGuardDone = () => { if (shownLicense) staffGates.admit(); shownLicense = false; };
  const sensorGates = createSensorGates(scene, physics, sceneResources);
  mound.lift();
  // Navigation obstacles: every building (entered through its door) and the ponds.
  const navObstacles = [
    ...campus.buildings.map((b) => {
      const photoEdges = new Set((facades?.photos[String(b.id)]?.edges ?? []).map((e) => e.edge));
      const e = b.sealed ? null : traced?.entrances[String(b.id)]?.find((d) => !d.shut) ?? (hasInterior(b) ? buildingEntrance(b, campus.roads, photoEdges) : null);
      let door: { x: number; z: number } | null = null;
      if (e) {
        const r = b.outer, n = r.length / 2, j = (e.edge + 1) % n;
        const dx = r[j * 2]! - r[e.edge * 2]!, dz = r[j * 2 + 1]! - r[e.edge * 2 + 1]!, len = Math.hypot(dx, dz) || 1;
        const ux = dx / len, uz = dz / len; // rings are CCW: (uz, −ux) points out of the building
        door = { x: r[e.edge * 2]! + ux * e.along + uz * 1.6, z: r[e.edge * 2 + 1]! + uz * e.along - ux * 1.6 };
      }
      return { ring: b.outer, door };
    }),
    ...PONDS.map((p) => ({ ring: p.ring, door: null })),
    ...designBlockers().map((ring) => ({ ring, door: null })), // 設計三棟的門樓台階、坡道、矮牆
    ...dormGLotBlockers().map((ring) => ({ ring, door: null })), // 宿舍 G 區後方停車場的車格
    ...futureBlockers().map((ring) => ({ ring, door: null })), // 未來學院台階平台、工坊棚架、卡璐佶平台
    ...[...rinkBlockers(), ...baseballBlockers(), ...tennisFence(campus)].map((ring) => ({ ring, door: null })),
    ...researchBlockers().map((ring) => ({ ring, door: null })), // 產學研廣場花台、停車格、地下室坡道
    ...engineeringBlockers().map((ring) => ({ ring, door: null })), // 工程學院前庭草坪、車棚、四館凸窗、臥石
    ...staffBlockers().map((ring) => ({ ring, door: null })), // 學人宿舍一帶的車棚、鐵欄杆、幼兒園遊具
    ...eastLotBlockers().map((ring) => ({ ring, door: null })), // 工程四館後停車場的車格與機車棚
    ...cafeteriaBlockers().map((ring) => ({ ring, door: null })), // 學生餐廳的塔、車棚、機房棚、停車格
    ...yunxuBlockers().map((ring) => ({ ring, door: null })), // 雲旭樓鐵棚、銅像、黃色小屋、砂石槽
    ...humanitiesBlockers().map((ring) => ({ ring, door: null })), // 人科兩館的台階、坡道、機房、貨櫃
    ...adminQuadBlockers().map((ring) => ({ ring, door: null })), // 行政大樓／國際會議廳連廊的柱列：走門樓
    ...dormYard.blockers.map((ring) => ({ ring, door: null })), // dorm courtyard walls: through the gates
    ...constructionAreas.map((ring) => ({ ring, door: null })), // 施工圍籬：整區繞開
    { ring: gPit.ring, door: null }, // 學生宿舍G 小車道（下沉）
    ...sunkenGrounds().rings.map((ring) => ({ ring, door: null })), // 低窪草坪、易習堂下沉通道
  ];
  const navGraph = buildNavGraph(campus, navObstacles);
  const roadGraph = buildNavGraph(campus, navObstacles, { roadsOnly: true }); // the road race keeps to the roads
  /** Navigation toward a road-race checkpoint follows the roads too (set by each navigate command). */
  let navRoads = false;
  const navRoute = (ax: number, az: number, bx: number, bz: number): number[] => (navRoads ? roadGraph : navGraph).route(ax, az, bx, bz);
  const navLine = createNavLine(scene, sceneResources);
  /** Everything that takes you to another floor: stair curtains, lifts, and the dorm's teleporting doors. */
  const buildingLinks = new WeakMap<HandBuiltBuilding, NavLink[]>();
  const linksOf = (b: HandBuiltBuilding): NavLink[] => {
    let out = buildingLinks.get(b);
    if (out) return out;
    const spot = (p: readonly [number, number, number]): { x: number; y: number; z: number } => { const [x, z] = b.planToWorld(p[0], p[2]); return { x, y: p[1], z }; };
    out = b.stairPortals.map((p) => ({ from: spot(p.at), to: spot(p.to), via: `${p.up ? '上樓' : '下樓'}到 ${p.level}`, cost: 6 }));
    const stops = b.source.levels.flatMap((l) => { const e = l.built && l.elevator !== false ? b.source.floors[l.id]?.elevator : undefined; return e ? [{ id: l.id, at: spot([e.landing[0], l.elevation, e.landing[1]]) }] : []; });
    for (const a of stops) for (const c of stops) if (a !== c) out.push({ from: a.at, to: c.at, via: `搭電梯到 ${c.id}`, cost: 14 });
    buildingLinks.set(b, out);
    return out;
  };
  const dormLinks: NavLink[] = [];
  if (unit && unitBuilding && lobbyDoor) {
    const at = (p: readonly [number, number], y: number): { x: number; y: number; z: number } => { const [x, z] = unitBuilding.planToWorld(p[0], p[1]); return { x, y, z }; };
    const out = (m: number): { x: number; y: number; z: number } => ({ x: lobbyDoor.x + lobbyDoor.outX * m, y: lobbyDoor.floor, z: lobbyDoor.z + lobbyDoor.outZ * m });
    dormLinks.push(
      { from: out(0.4), to: at(unit.arrive.at, DORM_C_UNIT_FLOOR), via: '進宿舍', cost: 3 },
      { from: at(unit.leave, DORM_C_UNIT_FLOOR), to: out(2.2), via: '離開宿舍', cost: 3 },
      ...unit.roomDoors.flatMap((r): NavLink[] => {
        // Used right at the door, landing a little further in.
        const hall = (m: number): ReturnType<typeof at> => at([r.at[0] + r.out[0] * m, r.at[1] + r.out[1] * m], DORM_C_UNIT_FLOOR);
        const room = (m: number): ReturnType<typeof at> => at([r.inside[0], r.inside[1] - m], DORM_C_ROOMS_FLOOR);
        return [{ from: hall(0.5), to: room(1.2), via: `進${r.name}`, cost: 2 }, { from: room(0.5), to: hall(1.2), via: `離開${r.name}`, cost: 2 }];
      }),
    );
  }
  const underground = new Set([unitBuilding, roomsBuilding]);
  const navigator = createNavigator({
    physics, campus, buildings,
    groundMeshes: () => env.groundMeshes(),
    blocks: navObstacles.slice(0, campus.buildings.length).filter((_, i) => !campus.buildings[i]!.replacedBy || campus.buildings[i]!.replacedBy === HUMANITIES || campus.buildings[i]!.replacedBy === ENGINEERING || campus.buildings[i]!.replacedBy === YUNXU || campus.buildings[i]!.replacedBy === STAFF || campus.buildings[i]!.replacedBy === DESIGN || campus.buildings[i]!.replacedBy === FUTURE || campus.buildings[i]!.replacedBy === RESEARCH),
    planned: handBuilt.filter((b) => !underground.has(b)),
    closed: [PONDS[1]!.ring, ...constructionAreas, ...campus.buildings.filter((b) => b.sealed && b.name && (b.replacedBy === 'library')).map((b) => b.outer)], // 圖書館不開放：外框整塊不能走
    isPit: (x, z) => inPit(x, z),
    water: (x, z) => { const p = pondAt(x, z); return p ? waterLevel(p, lakeBank, x, z) : NaN; },
    pitBoxes: [dormPit.ring, gPit.ring, ...lowGround.rings, [...lakeBank.hole, ...lakeBank.grassRing, ...lakeBank.farRing], ...(court?.rings ?? []), ...PONDS.map((p) => p.ring)].map((r) => {
      const xs = r.filter((_, i) => i % 2 === 0), zs = r.filter((_, i) => i % 2 === 1), pad = 2;
      return [Math.min(...xs) - pad, Math.min(...zs) - pad, Math.max(...xs) + pad, Math.max(...zs) + pad] as const;
    }),
    links: () => [...buildings().flatMap(linksOf), ...dormLinks],
  });
  // 管一前腳踏車停車場：停著的車可以騎，騎到空格旁按 E 停好（使用者 2026-12-10）。
  const maBikes = mgmtBikeSlots(ma);
  // Lake-facing seat of the outer picnic table. Use the same range for the prompt and pickup.
  // A5 men's room, last stall. The toilet seat is 44 cm above the floor.
  const [cubeX, cubeZ] = activity!.planToWorld(-22.62, -4.27);
  const cube = createItemModel('poop').group;
  cube.scale.setScalar(.24);
  cube.position.set(cubeX, B1_FLOOR + .44 + .68 * .12, cubeZ);
  scene.add(sceneResources.object(cube));
  const syncCube = () => {
    cube.visible = !actions.hasItem('poop') && !storyStore.getState().progress.achievements.toiletTreasure;
  };
  syncCube();
  const stopCubeSync = storyStore.subscribe((s, prev) => {
    if (s.progress.achievements !== prev.progress.achievements) syncCube();
  });
  const hand = sceneResources.object(lakeHand());
  const hx = 86.6, hz = 226;
  hand.position.set(hx, waterLevel(pondAt(hx, hz), lakeBank, hx, hz), hz);
  scene.add(hand);
  const nearbySecret = () => {
    const x = Transform.x[eid]!, y = Transform.y[eid]!, z = Transform.z[eid]!;
    if (cube.visible && Math.abs(y - B1_FLOOR) < .85 && Math.hypot(x - cubeX, z - cubeZ) < 1.15) return 'cube';
    if (Math.abs(y - hand.position.y) < 1.65 && Math.hypot(x - hx, z - hz) < 1.85) return 'hand';
    return null;
  };

  const formulaKey = createItemModel('formulaKey').group;
  const [keyX,keyZ] = activity!.planToWorld(27.2,-5.48);
  formulaKey.scale.setScalar(.19);
  formulaKey.rotation.set(-Math.PI/2,0,.82);
  formulaKey.position.set(keyX,B1_FLOOR+.47,keyZ);
  formulaKey.visible = !actions.hasItem('formulaKey');
  scene.add(sceneResources.object(formulaKey));
  const nearFormulaKey = () => formulaKey.visible && Math.abs(Transform.y[eid]! - B1_FLOOR) < 1 &&
    Math.hypot(Transform.x[eid]! - keyX, Transform.z[eid]! - keyZ) <= 1.65;
  const [carX,carZ] = activity!.planToWorld(44,1);
  const [startX,startZ] = activity!.planToWorld(17.8,42);
  const carYaw = activity!.planFacing([0,1]);
  const bikes = createBikeSystem(scene, sceneResources, [
    {kind:'formula', x:carX, z:carZ, y:B1_FLOOR, yaw:carYaw},
    ...dormRideables(), ...adminQuadBikes(), ...humanitiesBikes(), ...designBikes(), ...futureBikes(), ...engineeringBikes(), ...yunxuBikes(), ...cafeteriaBikes(), ...maBikes.parked, ...(ma ? shedBikes(ma, MA_SHED_SITES, MA_SHED_DEPTH) : []), ...shedBikes(MB_SHED_FRAME, MB_SHED_SITES, MB_SHED_DEPTH, 5000), ...activityBikes()], maBikes.slots);
  const inPit = (x: number, z: number): boolean => dormPit.contains(x, z) || gPit.contains(x, z) || lowGround.contains(x, z) || lakeBank.contains(x, z) || !!court?.contains(x, z) || !!pondAt(x, z);
  const traffic = createTraffic(scene, campus, sceneResources, inPit, constructionAreas, insideStaff);
  /** 路跑 day: the campus walkers and every vehicle are taken off (the runners own the course). */
  let raceMode = false;
  const applyAmbient = (a: GameState['ambient']): void => {
    traffic.setEnabled('people', a.people && !raceMode);
    traffic.setEnabled('vehicles', a.vehicles && !raceMode);
  };
  applyAmbient(gameStore.getState().ambient);
  const centreOf = (name: string): { x: number; z: number } | null => {
    const b = campus.buildings.find((q) => q.name === name);
    if (!b) return null;
    let x = 0, z = 0;
    const n = b.outer.length / 2;
    for (let i = 0; i < n; i++) { x += b.outer[i * 2]!; z += b.outer[i * 2 + 1]!; }
    return { x: x / n, z: z / n };
  };
  /** Nearest point on a campus road or walkway (race checkpoints). */
  const snapToRoad = (x: number, z: number, roadsOnly = false): { x: number; z: number } => {
    let best = { x, z }, bestD = Infinity;
    for (const r of campus.roads) {
      if (roadsOnly && r.kind === 'walkway') continue;
      for (let i = 2; i < r.points.length; i += 2) {
        const ax = r.points[i - 2]!, az = r.points[i - 1]!, dx = r.points[i]! - ax, dz = r.points[i + 1]! - az;
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
        const qx = ax + dx * t, qz = az + dz * t, dd = Math.hypot(qx - x, qz - z);
        if (dd < bestD) { bestD = dd; best = { x: qx, z: qz }; }
      }
    }
    return best;
  };
  const story = createStoryRuntime({
    scene, physics, tracker: sceneResources, campus,
    placeOf: (name) => {
      if (name === '籃球場') { const h = courts.hoops[0]; return h ? { x: h.x, z: h.z } : null; }
      if (name === '排球場') { const v = courts.volley[0]; return v ? { x: v.x, z: v.z } : null; }
      if (name === '足球場' && playground) { const [x, z] = playground.pitch.toWorld(playground.pitch.halfLength - 11, 0); return { x, z }; }
      if (name === '路跑起點') return snapToRoad(RACE_ROUTE[0]!.x, RACE_ROUTE[0]!.z, true);
      if (name === 'MA214' && ma) { const [x, z] = ma.planToWorld(47.75, 19.25); return { x, z, y: 3.6 }; }
      if (name === '資管系辦' && ma) { const [x, z] = ma.planToWorld(23.75, 22.5); return { x, z, y: 3.6 }; } // the end of the counter
      if (name === 'MB109' && mb) { const [x, z] = mb.planToWorld(30.45, 49); return { x, z }; } // the free strip behind the last row
      if (name === '學餐餐桌') return { ...CAFETERIA_TABLE };
      if (name === '街宣') return { ...PROMO_STAND };
      if (name === '聯誼廣場') return { ...MIXER_PLAZA };
      if (name === '社團博覽會') return { ...FAIR_CENTRE, y: B1_FLOOR };
      if (name === MY_BED) { const b = dormBeds.find((s) => s.room === MY_ROOM.label), at = b && dormBedLadder.get(b); return at ? { ...at } : null; }
      // On the lawn strip in front of 管理一館's bike sheds (使用者截圖圈的草地): snapped to the walk under the shed it stood on its roof.
      if (name === '管院貓咪') return { x: -108.94, z: -138.84 }; // 北環路 t 119.3, 5.56 m north of its centreline (mid lawn)
      if (name === '操場黑狗' && playground) { const [x, z] = playground.pitch.toWorld(-24, 12); return { x, z }; }
      if (name === '宿舍大笨鳥') return { x: -9.5, z: 335 };
      if (name === '操場') return playground ? { ...playground.startSpot } : null;
      if (name === '大門') return centreOf('警衛室');
      if (name === '校門噴泉') return fountainSpot();
      // 學生宿舍C is three OSM parts; the story's dorm is the courtyard by the C entrance where you start.
      if (name === '學生宿舍C') return { x: -15, z: 331 };
      return centreOf(name);
    },
    roadRoute: (ax, az, bx, bz) => roadGraph.route(ax, az, bx, bz),
    setClock: (m) => { clockSeconds = m - START_MINUTES; actions.setGameMinutes(m); },
    fade: (mid) => {
      actions.setFading(true);
      window.setTimeout(() => { mid(); actions.setFading(false); }, 600);
    },
    navigate: (x, z, name, quiet, roads, y) => dispatch({ type: 'navigate', x, z, name, quiet, roads, ...(y === undefined ? {} : { y }) }),
    openStoryModal: () => api.openModal('story'),
    closeStoryModal: () => api.closeModal(),
    sound: (n) => audio.play(n),
    groundAt: (x, z) => groundHeightAt(x, z),
    blocked: inPit,
    cooperativeClerk,
    hilife: hilife ? { counter: hilife.counter, clerk: hilife.clerk } : null,
    putInBed: (place) => putInBed(place),
    standUp: () => standUp(),
    roomAt: (x, y, z) => {
      for (const b of buildings()) {
        // Plan coordinates by inverting the plan → world transform (two basis points).
        const [ax, az] = b.planToWorld(0, 0), [bx, bz] = b.planToWorld(1, 0), [cx, cz] = b.planToWorld(0, 1);
        const ux = bx - ax, uz = bz - az, vx = cx - ax, vz = cz - az, det = ux * vz - uz * vx;
        if (Math.abs(det) < 1e-9) continue;
        const rx = x - ax, rz = z - az;
        const px = (rx * vz - rz * vx) / det, py = (ux * rz - uz * rx) / det;
        const levels = [...b.source.levels].sort((p, q) => p.elevation - q.elevation);
        const lvl = levels.filter((l) => l.elevation <= y + 0.5).pop();
        const plan = lvl ? b.source.floors[lvl.id] : undefined;
        const sp = plan?.spaces.find((q) => q.rects.some(([x0, y0, x1, y1]) => px >= x0 && px <= x1 && py >= y0 && py <= y1));
        if (sp) return sp.code ?? sp.id;
      }
      return null;
    },
    seatIn: (_building, room) => {
      let best: Seat | null = null, bestD = Infinity;
      for (const b of buildings()) for (const st of b.seats) {
        if (st.kind !== 'chair' || st.room !== room) continue;
        const d = Math.hypot(st.x - Transform.x[eid]!, st.z - Transform.z[eid]!);
        if (d < bestD) { bestD = d; best = st; }
      }
      if (!best) return false;
      sitOn(best);
      return true;
    },
    sitAt: (x, z, standX, standZ) => {
      const st = buildings().flatMap((b) => b.seats).find((q) => q.kind === 'chair' && Math.hypot(q.x - x, q.z - z) < 0.3);
      if (st) sitOn(st, { x: standX, y: st.base, z: standZ });
      else { teleport(standX, moundAt(standX, standZ) + 0.1, standZ); renderSyncSystem(world, 1); }
    },
    sitWind: (i, s, y) => sitOn({ kind: 'chair', x: s.x, y: y + 0.45, z: s.z, base: y, yaw: s.yaw, building: WIND_SEATS, room: String(i) }, { x: s.standX, y, z: s.standZ }),
    openStall: (menu) => {
      actions.setShop({ title: RESTAURANTS[menu].name, items: STALL_MENUS[menu], menu });
      api.openModal('shop');
    },
    dormDoor: lobbyDoor,
    goOutsideDorm: (after) => {
      // In front of the 學生宿舍C lobby (the dorm courtyard spawn if that door isn't known).
      actions.setFading(true);
      window.setTimeout(() => {
        if (seat) standUp();
        const x = lobbyDoor ? lobbyDoor.x + lobbyDoor.outX * 2.4 : campus.spawn.x;
        const z = lobbyDoor ? lobbyDoor.z + lobbyDoor.outZ * 2.4 : campus.spawn.z;
        const facing = lobbyDoor ? Math.atan2(lobbyDoor.outX, lobbyDoor.outZ) : campus.spawn.facing;
        teleport(x, lobbyDoor ? lobbyDoor.floor : 0, z, facing);
        renderSyncSystem(world, 1);
        rig.snap(readFocus(), facing + Math.PI);
        actions.setFading(false);
        after();
      }, 350);
    },
    shove: (dx, dz) => shiftPlayer(dx, dz),
    teleportTo: (x, z) => { teleport(x, moundAt(x, z) + 0.3, z); renderSyncSystem(world, 1); },
    goHome: () => {
      if (seat) standUp();
      bikes.dismount();
      teleport(spawn.x, spawn.y, spawn.z, spawn.facing);
      renderSyncSystem(world, 1);
      rig.snap(readFocus(), spawn.facing + Math.PI);
    },
    openPhone: (from) => {
      storyActions.focusThread(from);
      actions.setPhonePage('chat');
      if (gameStore.getState().modal === 'none') api.openModal('phone');
    },
    snapToRoad: (x, z, roadsOnly) => snapToRoad(x, z, roadsOnly),
  });
  const onSport = (kind: 'basketball' | 'volleyball' | 'soccer' | 'tennis', score: number): void => { if (kind !== 'tennis') storyEvents.sport(kind, score); };
  const onTrack = (t: number): void => storyEvents.track(t);
  sportFinished.add(onSport);
  trackFinished.add(onTrack);
  const navPointer = createNavPointer();
  let inWater = false;
  let swimStroke = 0;
  let lastWake = 0;
  let lastNight = -1;
  const storyFrame: StoryFrame = { x: 0, y: 0, z: 0, area: null, minutes: 0, riding: false, sprinting: false, playing: false, viewYaw: 0, seatedIn: null, seatedRoom: null, bed: null, lying: false, jumps: 0, modal: 'none' };
  const insideBuilding = createBuildingTest(campus);
  // --- 腳步聲與騎車聲: a footfall each time a leg reaches the end of its swing (the same phase the legs are posed from).
  const groundSurface = createGroundSurface(campus);
  let lastFall = 0;
  /** 倒車: S held on a bike, scooter or car. */
  const backHeld = (): boolean => (input.held() & (Action.Back | Action.Forward)) === Action.Back;
  /** Speed along your heading (m/s), below 0 when rolling back. */
  const rollSpeed = (): number => Velocity.x[eid]! * Math.sin(Transform.rotY[eid]!) + Velocity.z[eid]! * Math.cos(Transform.rotY[eid]!);
  /** 0 … 1: how far the driver has turned to look behind. */
  let lookBack = 0;
  const footsteps = (riding: boolean): void => {
    const foley = audio.foley;
    if (!foley) return;
    const live = gameStore.getState().phase === 'playing', speed = Math.hypot(Velocity.x[eid]!, Velocity.z[eid]!);
    const cycling = live && riding && bikes.riddenKind === 'bike' && CharacterMotor.grounded[eid] === 1;
    foley.bike(cycling ? speed : 0, (input.held() & MOVE_BITS) !== 0);
    // 機車引擎聲（使用者 2026-12-28）: idling where it stands, revving with W held; silent, but still running, while the game is paused.
    foley.engine(riding && bikes.riddenKind === 'scooter', live ? 1 : 0, speed, (input.held() & Action.Forward) !== 0);
    foley.reversing(live && riding && bikes.riddenKind !== 'bike' && rollSpeed() < -0.2);
    const fall = Math.floor((crouching ? crouchGait : AnimState.phase[eid]!) / Math.PI + 0.5) % 2; // which leg is in front (the phase wraps at a full turn)
    if (fall === lastFall) return;
    lastFall = fall;
    if (!live || riding || seat || knock || inWater || speed < 0.5 || CharacterMotor.grounded[eid] !== 1) return;
    const x = Transform.x[eid]!, y = Transform.y[eid]!, z = Transform.z[eid]!;
    const surface = y < -3 || navigator.indoors({ x, y, z }) ? 'indoor' : Math.abs(y - moundAt(x, z)) > 0.05 ? 'hard' : groundSurface(x, z);
    foley.step(surface, crouching ? 'crouch' : speed > CHARACTER.walkSpeed + 0.8 ? 'run' : 'walk');
  };
  const moveMods: MoveModifiers = { fly: false, noclip: false, speed: 1, bike: false, blocked: null };
  const joints = findMascotJoints(model.root);
  // The joints' rest transforms. Lying, sitting, riding and falling pose the joints by hand on top of the
  // animation; the clips only rewrite what they animate, so each frame starts from rest — otherwise getting
  // out of bed left the body tipped flat on the floor while idle (使用者 2026-12-09：開場對話後躺在地板).
  const jointRest = joints
    ? ([joints.body, joints.head, joints.armL, joints.armR, joints.legL, joints.legR, ...joints.leaves] as unknown as Group[]).map((o) => ({ o, p: o.position.clone(), q: o.quaternion.clone(), s: o.scale.clone() }))
    : [];
  const restJoints = (): void => { for (const r of jointRest) { r.o.position.copy(r.p); r.o.quaternion.copy(r.q); r.o.scale.copy(r.s); } };
  // Inspect view: the item held up in front of the camera (turned with the mouse) and in the hand.
  let held: { id: string; view: ItemModel; hand: ItemModel } | null = null;
  /** 蹲下: held Ctrl (or the story's sneak); the duck-walk phase. */
  let crouching = false;
  let crouchGait = 0;
  /** The broom or mop in the right hand (selected on the hotbar). */
  let handTool: { id: string; g: Group } | null = null;
  const heldTurn = { yaw: 0, pitch: 0, zoom: 1 };
  const heldEuler = new Euler(0, 0, 0, 'YXZ');
  const heldQ = new Quaternion();
  const viewDir = new Vector3();
  const dropHeld = (): void => {
    if (!held) return;
    held.view.dispose();
    held.hand.dispose();
    held = null;
  };
  // Wardrobe clothes follow the saved outfit. Opening the wardrobe turns you round (back to the
  // wardrobe) and swings the camera in front of you; the view is shifted so you stand on the left of
  // the screen, beside the panel on the right (使用者 2026-12-09，參考 Watch Dogs 2 的衣櫃).
  const outfitter = createOutfitter(model.root);
  const afterEffects = createAfterEffects(model.root, camera, palette, playerResources, () => audio.groan());
  outfitter.apply(storyStore.getState().progress.outfit ?? {});
  const wardrobeRay = new Raycaster();
  /** Camera pitch while the wardrobe is open: nearly level, looking at you. */
  const WARDROBE_PITCH = 0.12;
  /** What the wardrobe view fits in, feet to the top of a tall hat (m). */
  const WARDROBE_TALL = 1.92;
  const wardrobeTop = new Vector3();
  const isPart = (o: Object3D | null, root: Object3D): boolean => { for (; o; o = o.parent) if (o === root) return true; return false; };
  /** Yaw of the camera straight in front of you while the wardrobe is open, or null. */
  let wardrobeFront: number | null = null;
  const awakeCam = createAwakeCamera(scene, camera);
  const unsubOutfit = storyStore.subscribe((st, prev) => {
    if (st.progress.outfit !== prev.progress.outfit) outfitter.apply(st.progress.outfit ?? {});
    const open = st.scene?.kind === 'wardrobe', was = prev.scene?.kind === 'wardrobe';
    if (open && !was) {
      // Face the most open way (the room is cramped): the camera in front of you needs room to back off.
      // Rays test what is drawn, not colliders: furniture such as the wardrobe itself has none, and the
      // camera would sit inside it. Ties go to turning round, back to the wardrobe you walked up to.
      let facing = Transform.rotY[eid]! + Math.PI, room = -1;
      // Along the camera's own arm: from the pivot, rising at the wardrobe pitch (loft beds hang overhead).
      const from = new Vector3(Transform.x[eid]!, Transform.y[eid]! + CAMERA.pivotHeight, Transform.z[eid]!);
      wardrobeRay.far = CAMERA.distance;
      wardrobeRay.camera = camera; // sprites (labels) need it to be hit-tested
      const start = facing, free: number[] = [];
      for (let k = 0; k < 16; k++) {
        const a = start + (k * Math.PI) / 8;
        wardrobeRay.set(from, new Vector3(Math.sin(a) * Math.cos(WARDROBE_PITCH), Math.sin(WARDROBE_PITCH), Math.cos(a) * Math.cos(WARDROBE_PITCH)));
        const hit = wardrobeRay.intersectObjects(scene.children, true).find((h) => h.object.visible && (h.object as Mesh).isMesh && !isPart(h.object, model.root));
        free.push(hit ? hit.distance : CAMERA.distance);
      }
      // The arm is a fat probe: a direction only counts as clear as its neighbours (22.5° either side),
      // or it grazes a wall corner and the camera ends up against your face.
      for (let k = 0; k < 16; k++) {
        const clear = Math.min(free[k]!, free[(k + 1) % 16]!, free[(k + 15) % 16]!);
        if (clear > room + 0.25) { room = clear; facing = start + (k * Math.PI) / 8; }
      }
      Transform.rotY[eid] = Transform.prevRotY[eid] = facing;
      wardrobeFront = facing;
      rig.aim(facing, WARDROBE_PITCH);
    } else if (!open && was && wardrobeFront !== null) {
      rig.aim(wardrobeFront + Math.PI, CAMERA.defaultPitch); // back behind you
      wardrobeFront = null;
    }
  });
  const ridePose = createPose();

  const focus: CameraFocus = { x: 0, y: 0, z: 0, sprinting: false, landingSeq: 0, landingSpeed: 0 };
  /** 0.6 while lying on a bed (set in sitOn / standUp; declared here because readFocus runs before `seat` exists). */
  let lyingDrop = 0;
  const readFocus = (): CameraFocus => {
    const obj = objects[eid];
    if (obj) {
      focus.x = obj.position.x;
      focus.y = obj.position.y;
      focus.z = obj.position.z;
      // Lying on a bed: pivot (focus + 1.1) just above the body, not 1.1 m up — on a C3 loft bed (2.06 m) that put it
      // above the 3 m ceiling and the spring arm cast started outside the room (使用者 2026-12-03：上床會穿模).
      focus.y -= lyingDrop;
      focus.bodyLift = lyingDrop; // the camera's ceiling probe starts from the body, not inside the mattress
    }
    focus.sprinting = CharacterMotor.sprinting[eid] === 1 && Math.hypot(Velocity.x[eid]!, Velocity.z[eid]!) > 0.5;
    focus.landingSeq = CharacterMotor.landingSeq[eid]!;
    focus.landingSpeed = CharacterMotor.landingSpeed[eid]!;
    return focus;
  };
  /** Destination of a load in progress: the world streams around it instead of the player. */
  let streamAt: { x: number; y: number; z: number } | null = null;
  const teleport = (x: number, y: number, z: number, facing?: number): void => {
    // Load a hand-built interior at the destination first (e.g. the dorm room). While a save loads, the
    // load target counts as well: being held in a seat teleports you every step, and without this that
    // would unload the interior the loader is waiting for, over and over.
    for (const b of handBuilt) b.update(x, y, z, streamAt);
    bodies[eid]?.setTranslation({ x, y: y + CAPSULE_CENTER_OFFSET, z }, true);
    Transform.x[eid] = Transform.prevX[eid] = x;
    Transform.y[eid] = Transform.prevY[eid] = y;
    Transform.z[eid] = Transform.prevZ[eid] = z;
    if (facing !== undefined) Transform.rotY[eid] = Transform.prevRotY[eid] = facing;
    Velocity.x[eid] = Velocity.y[eid] = Velocity.z[eid] = 0;
  };
  renderSyncSystem(world, 1);
  rig.snap(readFocus(), spawn.facing + Math.PI); // start behind the character

  // --- Sitting on chairs and lying on beds (E, or the story puts you in bed) -------------------
  let seat: { s: Seat; x: number; y: number; z: number; facing: number; standX: number; standY: number; standZ: number } | null = null;
  const MOVE_BITS = Action.Forward | Action.Back | Action.Left | Action.Right | Action.Jump;
  const nearestSeat = (): Seat | null => {
    const px = Transform.x[eid]!, py = Transform.y[eid]!, pz = Transform.z[eid]!;
    let best: Seat | null = null, bestD = Infinity;
    const look = (list: readonly Seat[]): void => {
      for (const st of list) {
        if (Math.abs(st.base - py) > 0.7 || story.seatTaken(st.x, st.z)) continue;
        const at = dormBedLadder.get(st) ?? st; // a loft bed is reached from its ladder
        const d = Math.hypot(at.x - px, at.z - pz);
        if (d < (dormBedLadder.has(st) ? 0.9 : st.kind === 'bed' ? 1.5 : 0.95) && d < bestD) { best = st; bestD = d; }
      }
    };
    for (const b of buildings()) look(b.seats);
    look(dormBeds);
    if (mgmtCourtyard) look(mgmtCourtyard.seats); // 雲鄉's chairs, stools and bench
    return best;
  };
  /** Free floor beside a bed (the room side): the longer clear ray of the two sideways. */
  /** A free standing spot on the floor (nothing overlapping a body-sized probe). */
  const standProbe = new RAPIER.Capsule(0.45, 0.3);
  const freeAt = (x: number, base: number, z: number): boolean =>
    !physics.intersectionWithShape({ x, y: base + 0.82, z }, { x: 0, y: 0, z: 0, w: 1 }, standProbe, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, colliders[eid]);
  /** Where to stand after getting out of bed: the first free spot beside it (room side first), else its foot end. */
  const besideBed = (st: Seat): { x: number; z: number } => {
    const lx = Math.cos(st.yaw), lz = -Math.sin(st.yaw), hx = Math.sin(st.yaw), hz = Math.cos(st.yaw);
    const spots: [number, number][] = [];
    for (const d of [0.95, 1.25, 1.6]) for (const side of [1, -1]) for (const along of [0, -0.6, 0.6]) spots.push([lx * side * d + hx * along, lz * side * d + hz * along]);
    for (const d of [1.4, 1.8]) spots.push([-hx * d, -hz * d], [hx * d, hz * d]);
    const free = spots.find(([dx, dz]) => freeAt(st.x + dx, st.base, st.z + dz));
    const [dx, dz] = free ?? [lx * 0.95, lz * 0.95];
    return { x: st.x + dx, z: st.z + dz };
  };
  const sitOn = (st: Seat, stand?: { x: number; y: number; z: number }): void => {
    const up = stand ?? dormBedLadder.get(st) ?? (st.kind === 'bed' ? { ...besideBed(st), y: st.base } : { x: Transform.x[eid]!, y: Transform.y[eid]!, z: Transform.z[eid]! });
    const hx = Math.sin(st.yaw), hz = Math.cos(st.yaw);
    lyingDrop = st.kind === 'bed' ? 0.6 : 0;
    seat = st.kind === 'bed'
      ? { s: st, x: st.x - hx * 0.25, y: st.y, z: st.z - hz * 0.25, facing: st.yaw + Math.PI, standX: up.x, standY: up.y, standZ: up.z }
      : { s: st, x: st.x, y: st.base, z: st.z, facing: st.yaw, standX: up.x, standY: up.y, standZ: up.z };
    teleport(seat.x, seat.y, seat.z, seat.facing);
    renderSyncSystem(world, 1);
    if (st.kind === 'chair') rig.snap(readFocus(), st.yaw + Math.PI); // look where the seat faces (the board)
    // Lying down: swing the camera out to the open side of the bed (where you climbed up), so it looks across
    // at the character under the low loft ceiling instead of pinning behind its head (使用者 2026-12-05：上床人物＆視角跑掉).
    else if (st.kind === 'bed' && Math.hypot(up.x - st.x, up.z - st.z) > 0.1) rig.snap(readFocus(), Math.atan2(up.x - st.x, up.z - st.z));
    storyEvents.sit(st.kind, st.building);
  };
  const standUp = (): void => {
    if (!seat) return;
    const s0 = seat;
    seat = null;
    lyingDrop = 0;
    teleport(s0.standX, s0.standY, s0.standZ, s0.facing + (s0.s.kind === 'bed' || s0.s.building === WIND_SEATS ? 0 : Math.PI)); // (into the 大風吹 circle)
    renderSyncSystem(world, 1);
    storyEvents.stand(s0.s.kind);
  };
  /** Getting up on purpose (E or a move key): not while the professor is lecturing. */
  let seatNagAt = 0;
  const tryStandUp = (): void => {
    const why = story.seatLock();
    if (why !== null) {
      const now = performance.now();
      if (why && now - seatNagAt > 2500) { seatNagAt = now; actions.toast(why); }
      return;
    }
    standUp();
  };
  // --- Checkpoints: where 「回到上一個紀錄點」 (pause menu) puts you back if you get stuck ---------
  // Taken when a story step begins and after every door / stair / elevator teleport, once you are
  // standing (not seated, riding or knocked down). Kept in this browser.
  type Checkpoint = { x: number; y: number; z: number; facing: number };
  const loadCheckpoint = (): Checkpoint | null => {
    try {
      const c = JSON.parse(localStorage.getItem(CHECKPOINT_KEY) ?? 'null') as Checkpoint | null;
      return c && [c.x, c.y, c.z, c.facing].every(Number.isFinite) ? c : null;
    } catch { return null; }
  };
  let checkpointTimer = 0;
  const takeCheckpoint = (delay = 1500): void => {
    window.clearTimeout(checkpointTimer);
    checkpointTimer = window.setTimeout(() => {
      if (seat || knock || bikes.ridden >= 0 || CharacterMotor.grounded[eid] !== 1) { takeCheckpoint(2000); return; }
      const c: Checkpoint = { x: Transform.x[eid]!, y: Transform.y[eid]!, z: Transform.z[eid]!, facing: Transform.rotY[eid]! };
      if (![c.x, c.y, c.z].every(Number.isFinite)) return;
      try { localStorage.setItem(CHECKPOINT_KEY, JSON.stringify(c)); } catch { /* private mode */ }
    }, delay);
  };
  storyStore.subscribe((s, prev) => {
    if (s.progress.day !== prev.progress.day || s.progress.step !== prev.progress.step) takeCheckpoint(2500);
  });
  /** 學生宿舍C: into the flat's living room by its front door (the C3 curtain), or back out in front of the C3 lobby. */
  const dormUnitTravel = (entering: boolean): void => {
    if (!unit || !unitBuilding || !lobbyDoor || gameStore.getState().fading) return;
    audio.foley?.door('swing', true);
    actions.setFading(true);
    window.setTimeout(() => {
      let x: number, y: number, z: number, facing: number;
      if (entering) {
        [x, z] = unitBuilding.planToWorld(unit.arrive.at[0], unit.arrive.at[1]);
        y = DORM_C_UNIT_FLOOR;
        facing = unitBuilding.planFacing(unit.arrive.facing);
      } else {
        x = lobbyDoor.x + lobbyDoor.outX * 2.2;
        z = lobbyDoor.z + lobbyDoor.outZ * 2.2;
        y = lobbyDoor.floor;
        facing = Math.atan2(lobbyDoor.outX, lobbyDoor.outZ);
      }
      teleport(x, y, z, facing);
      renderSyncSystem(world, 1);
      rig.snap(readFocus(), facing + Math.PI);
      actions.setFading(false);
      takeCheckpoint();
      audio.foley?.door('swing', false);
      actions.toast(entering ? '回到宿舍了' : '離開宿舍');
    }, 350);
  };
  /** Walked into the black curtain hung just inside the C3 lobby's open door (使用者：走進黑幕直接傳送到戶廳). */
  const inLobbyCurtain = (px: number, py: number, pz: number): boolean => {
    if (!lobbyDoor) return false;
    const dx = px - lobbyDoor.x, dz = pz - lobbyDoor.z;
    const depth = dx * lobbyDoor.outX + dz * lobbyDoor.outZ; // + toward the courtyard, − into the lobby
    const side = dx * -lobbyDoor.outZ + dz * lobbyDoor.outX;
    return depth < -lobbyDoor.curtain + 0.35 + 0.15 && depth > -2.5 && Math.abs(side) < lobbyDoor.halfWidth + 0.3 && Math.abs(py - lobbyDoor.floor) < 1.2;
  };
  // --- Bumping into people and vehicles; knocked down by a car --------------------------------
  /** Knocked down: thrown along (dx, dz), sliding until `speed` dies out or a wall stops it. */
  let knock: { t: number; total: number; dx: number; dz: number; speed: number; facing: number } | null = null;
  const KNOCK_TIME = 2.4;
  const shiftPlayer = (dx: number, dz: number): void => {
    const b = bodies[eid];
    if (!b) return;
    const p = b.translation();
    b.setTranslation({ x: p.x + dx, y: p.y, z: p.z + dz }, true);
    Transform.x[eid] = Transform.x[eid]! + dx;
    Transform.z[eid] = Transform.z[eid]! + dz;
  };
  /** Free distance along (dx, dz) at waist height before a wall or object. */
  const clearAhead = (dx: number, dz: number, max: number): number => {
    const ray = new RAPIER.Ray({ x: Transform.x[eid]!, y: Transform.y[eid]! + 0.5, z: Transform.z[eid]! }, { x: dx, y: 0, z: dz });
    const hit = physics.castRay(ray, max, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, colliders[eid], undefined, groundFilter);
    return hit ? hit.timeOfImpact : max;
  };
  /** Until when E neither gets you on nor off a vehicle (BIKE.switchDelay), in real time: the game clock lags on slow frames. */
  let vehicleLock = -Infinity;
  /**
   * Getting on, as drawn: the rider glides from where they stood (`from`) to the saddle, and a bike that had to make
   * room rolls from where it was parked (`bike`, as a saddle pose). The game itself has them there at once.
   */
  interface MountPose { x: number; y: number; z: number; yaw: number }
  let boarding: { index: number; t: number; time: number; from: MountPose; bike: MountPose } | null = null;
  const standingPose = createPose();
  const mix = (from: number, to: number, k: number): number => from + (to - from) * k;
  /** Room to try for a bike that does not fit as parked: how far to shift it, and how far to turn it. Nearest first. */
  const MOUNT_SHIFTS = [0, 0.1, 0.2, 0.35, 0.5, 0.75, 1, 1.4].flatMap((r) =>
    Array.from({ length: r ? 12 : 1 }, (_, k) => ({ dx: Math.sin((k * Math.PI) / 6) * r, dz: Math.cos((k * Math.PI) / 6) * r, r })))
    .flatMap((o) => [0, 1, -1, 2, -2, 3, -3, 4, -4].map((k) => ({ ...o, turn: (k * Math.PI) / 8, cost: o.r + Math.abs(k) * 0.25 })))
    .sort((p, q) => p.cost - q.cost);
  /**
   * Gets on bike or scooter `i` where it stands: the rider goes to its saddle. A bike parked too close to a wall
   * to be ridden is moved to the nearest place where it fits. False, with a toast, when a wall is in between or
   * there is no room at all.
   */
  const mountVehicle = (i: number): boolean => {
    const body = bikes.bodyOf(i), at = bikes.saddle(i), b = bikes.pose(i);
    const x = Transform.x[eid]!, y = Transform.y[eid]!, z = Transform.z[eid]!;
    const clearTo = (tx: number, tz: number): boolean => {
      const d = Math.hypot(tx - x, tz - z);
      return d < 0.01 || clearAhead((tx - x) / d, (tz - z) / d, d) >= d;
    };
    if (!clearTo(b.x, b.z)) { actions.toast('🚧 隔著牆，牽不到車'); return false; }
    const spot = MOUNT_SHIFTS.find((o) => {
      const px = at.x + o.dx, pz = at.z + o.dz;
      return clearTo(px, pz) && freeAt(px, y, pz) && (!body || controller.vehicleFits(eid, px, y, pz, at.yaw + o.turn, body, groundFilter));
    });
    if (!spot) { actions.toast('🚧 這裡太窄了，沒辦法上車'); return false; }
    const from = { x, y, z, yaw: Transform.rotY[eid]! };
    const px = at.x + spot.dx, pz = at.z + spot.dz;
    teleport(px, y, pz, at.yaw + spot.turn);
    bikes.mount(i);
    boarding = { index: i, t: 0, time: Math.min(BIKE.mountTimeMax, BIKE.mountTime + Math.hypot(px - x, pz - z) * BIKE.mountTimePerMetre), from, bike: at };
    vehicleLock = performance.now() + BIKE.switchDelay * 1000;
    return true;
  };
  const knockDown = (k: { dx: number; dz: number; speed: number }): void => {
    if (bikes.ridden >= 0) bikes.dismount();
    if (seat) standUp();
    const facing = Math.atan2(-k.dx, -k.dz); // facing what hit you, falling away from it
    knock = { t: 0, total: KNOCK_TIME, dx: k.dx, dz: k.dz, speed: Math.min(9, 2 + k.speed * 0.8), facing };
    Transform.rotY[eid] = Transform.prevRotY[eid] = facing;
    audio.play('thud');
    audio.play('hit');
    actions.toast(k.speed > 4 ? '💥 被車撞飛了！' : '💥 撞到車，跌倒了！');
  };

  // --- 稱號「強者」: a punch at whoever stands in front (F, or left click with an empty hotbar slot) ---------
  const PUNCH_TIME = 0.45, PUNCH_REACH = 1.7;
  /** Seconds into the punch, or -1. */
  let punchT = -1;
  const PUNCHED = ['好痛！強者饒命啊！', '救命！有人打人啦！', '欸！我又沒惹你！', '我的便當…！', '教官！這裡有人打人！'];
  const throwPunch = (): void => {
    const st = gameStore.getState();
    if (!story.strong || punchT >= 0 || st.phase !== 'playing' || st.modal !== 'none' || st.mapMode !== 'mini') return;
    if (seat || knock || inWater || crouching || bikes.ridden >= 0 || st.sport || st.race || st.countdown || raceMode || story.confined || storyStore.getState().scene) return;
    punchT = 0;
    const x = Transform.x[eid]!, y = Transform.y[eid]!, z = Transform.z[eid]!;
    const dx = -Math.sin(rig.yaw), dz = -Math.cos(rig.yaw); // where you look
    Transform.rotY[eid] = Transform.prevRotY[eid] = Math.atan2(dx, dz);
    audio.play('jump', 0.5);
    const who = story.punch(x, y, z, dx, dz, PUNCH_REACH) ?? (Math.abs(y) < 1.5 && traffic.punch(x, z, dx, dz, PUNCH_REACH) ? '路人' : null);
    if (!who) return;
    audio.play('thud', 0.8);
    audio.play('hit');
    successFx('碰！', { color: FX.boost, calm: true });
    actions.toast(`👊 ${stripEmoji(who)}：「${PUNCHED[Math.floor(Math.random() * PUNCHED.length)]!}」`);
  };

  /** Story: wake up in a bed of `place` (a dorm); false until its interior has streamed in. */
  const putInBed = (place: string): boolean => {
    const px = Transform.x[eid]!, pz = Transform.z[eid]!;
    let best: Seat | null = null, bestD = Infinity;
    // A bed right here (the game starts in the dorm room, 使用者：寢室 4 是出生點): wake up in the nearest one.
    for (const st of dormBeds) {
      if (!st.building.startsWith(place)) continue;
      const d = Math.hypot(st.x - px, st.z - pz);
      if (d < 15 && d < bestD) { bestD = d; best = st; }
    }
    if (best) {
      if (seat) standUp();
      bikes.dismount();
      sitOn(best);
      rig.snap(readFocus(), best.yaw + Math.PI);
      return true;
    }
    for (const b of buildings()) {
      if (!b.source.name.startsWith(place)) continue;
      for (const st of b.seats) {
        if (st.kind !== 'bed' || st.y - st.base > 1) continue; // a lower bed, not the top of a loft
        const d = Math.hypot(st.x - px, st.z - pz) + st.base * 4;
        if (d < bestD) { bestD = d; best = st; }
      }
    }
    if (!best) {
      // Lofts only: the top bunk then.
      for (const b of buildings()) {
        if (!b.source.name.startsWith(place)) continue;
        for (const st of b.seats) if (st.kind === 'bed') { const d = Math.hypot(st.x - px, st.z - pz) + st.base * 4; if (d < bestD) { bestD = d; best = st; } }
      }
    }
    if (!best) return false;
    if (seat) standUp();
    bikes.dismount();
    sitOn(best);
    rig.snap(readFocus(), best.yaw + Math.PI); // from the foot end, looking along the bed
    return true;
  };

  /** Height of what a ray from just over the ground hits, or null: nothing there (its chunk is still loading). */
  const groundHit = (x: number, z: number): number | null => {
    const top = moundAt(x, z) + 2.5;
    const ray = new RAPIER.Ray({ x, y: top, z }, { x: 0, y: -1, z: 0 });
    const hit = physics.castRay(ray, 20, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, colliders[eid], undefined,
      (c) => c.handle !== env.groundCollider.handle || !(library.isOverBasement(x, z) || activity?.isOverBasement(x, z) || !!court?.contains(x, z) || dormPit.contains(x, z) || gPit.contains(x, z) || lowGround.contains(x, z) || lakeBank.contains(x, z) || !!pondAt(x, z)));
    return hit ? top - hit.timeOfImpact : null;
  };
  /** Standing height at (x, z): the first floor below 2.5 m (library 1F / B1 slab or the ground). */
  const groundHeightAt = (x: number, z: number): number => {
    const raised = moundAt(x, z), y = groundHit(x, z) ?? 0;
    return raised > 0 ? Math.max(y, raised) : y; // a ray exactly on the grid of the raised ground's heightfield slips through
  };

  /** Water and the banks sloping into it (too steep to ride back up); a deck or bridge over it is dry. Where vehicles stop
   *  (使用者 2026-12-29：不可以進水／湖). */
  const wetAt = (x: number, z: number): boolean => !!pondAt(x, z) && (groundHit(x, z) ?? -Infinity) < WATER_Y + 0.2;
  /** From the rider to the front (or, backing up, the rear) wheels. */
  const wetReach = (kind: string | null, back: boolean): number => (kind === 'formula' ? (back ? 1.1 : 2) : kind === 'scooter' ? 0.9 : 0.7);

  // --- Area banner: which named place the player is in (building + storey, sports ground, gate).
  const areaBuildings = campus.buildings
    .filter((b) => b.name && b.inCampus && !UNLABELLED_NAMES.has(b.name))
    .map((b) => {
      let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
      for (let i = 0; i < b.outer.length; i += 2) {
        x0 = Math.min(x0, b.outer[i]!); x1 = Math.max(x1, b.outer[i]!);
        z0 = Math.min(z0, b.outer[i + 1]!); z1 = Math.max(z1, b.outer[i + 1]!);
      }
      return { b, x0, z0, x1, z1, storey: b.height / Math.max(1, b.levels) };
    });
  const inRing = (x: number, z: number, r: readonly number[]): boolean => {
    let inside = false;
    for (let i = 0, n = r.length / 2, j = n - 1; i < n; j = i++) {
      const xi = r[i * 2]!, zi = r[i * 2 + 1]!, xj = r[j * 2]!, zj = r[j * 2 + 1]!;
      if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
    }
    return inside;
  };
  // 操場 area: the whole stadium oval out to the terraces (trackLayout.ts).
  const stadium = playground ? trackLayout(campus) : null;
  const nearField = (x: number, z: number): boolean => {
    if (!stadium) return false;
    const [a, b] = stadium.toLocal(x, z);
    return Math.hypot(a - Math.max(-stadium.S / 2, Math.min(stadium.S / 2, a)), b) < stadium.outerR + 9;
  };
  /** The storey you are on: by the building's own floor levels (B1 too) where its plan is loaded, else by equal storeys. */
  const levelOn = (src: HandBuiltBuilding['source'] | undefined, y: number): string | undefined => {
    let on: { id: string; elevation: number } | undefined;
    for (const l of src?.levels ?? []) if (l.elevation <= y + 0.6 && (!on || l.elevation > on.elevation)) on = l;
    return on?.id;
  };
  const floorOf = (a: (typeof areaBuildings)[number], y: number): string => {
    const src = buildings().find((b) => b.source.osmIds?.includes(a.b.id) || b.source.osmReplaces.includes(a.b.name!))?.source;
    return levelOn(src, y) ?? `${Math.max(1, Math.floor((y + 0.4) / a.storey) + 1)}F`;
  };
  const areaAt = (x: number, y: number, z: number): { key: string; title: string; subtitle: string } | null => {
    for (const a of areaBuildings) {
      if (x < a.x0 || x > a.x1 || z < a.z0 || z > a.z1 || !inRing(x, z, a.b.outer)) continue;
      const name = a.b.name!;
      if (a.b.levels <= 1) return { key: name, title: name, subtitle: '' };
      const floor = floorOf(a, y);
      return { key: `${name}|${floor}`, title: name, subtitle: floor };
    }
    if (nearField(x, z)) return { key: '操場', title: '操場', subtitle: '跑道計時賽' };
    const lot = campus.parking?.find((l) => inRing(x, z, l.ring));
    if (lot) return { key: lot.name, title: '機車停車場', subtitle: lot.name.replace(/^機車停車場（|）$/g, '') };
    if (inGateArea(x, z)) return { key: '大門', title: '大門', subtitle: '國立雲林科技大學' };
    return null;
  };
  /** Spaces on a building's plan that are really outdoors. */
  const OPEN_AIR: ReadonlySet<string> = new Set(['湖側下沉廣場', '表演廳戶外走道']);
  /** How far from a dorm's walls still counts as being at it (m). */
  const DORM_NEAR = 14;
  /** Where the sign under the minimap says you are: 「管理一館｜2F」, 「學生宿舍｜C棟」 (使用者 2026-12-24). */
  const placeAt = (x: number, y: number, z: number, area: ReturnType<typeof areaAt>): { name: string; detail: string } => {
    if (y < DORM_C_ROOMS_FLOOR + 6) return { name: '學生宿舍', detail: 'C棟 2F' }; // the bedrooms, built below ground
    const dorm = /^學生宿舍(.+)$/;
    if (area) {
      const block = dorm.exec(area.title)?.[1];
      if (block) return { name: '學生宿舍', detail: `${block}棟 ${area.subtitle}`.trim() };
      const wing = /^(.+)\((.+)\)$/.exec(area.title); // 產學研大樓(北棟)
      if (wing) return { name: wing[1]!, detail: `${wing[2]!} ${area.subtitle}`.trim() };
      return { name: area.title, detail: area.key.includes('|') ? area.subtitle : '' };
    }
    // Rooms that reach past the building's outline on the map (活動中心's B1): by the plan of the storey you are on.
    for (const h of buildings()) {
      const name = h.source.osmReplaces[0], level = name && levelOn(h.source, y);
      if (!name || !level) continue;
      const [u, v] = h.worldToPlan(x, z);
      if (h.source.floors[level]?.spaces.some((s) => !OPEN_AIR.has(s.name) && s.rects.some((r) => u >= r[0] && u <= r[2] && v >= r[1] && v <= r[3]))) return { name, detail: level };
    }
    if (court?.contains(x, z)) return { name: '管理學院', detail: '中庭' };
    let near = DORM_NEAR, at = '';
    for (const a of areaBuildings) {
      const block = dorm.exec(a.b.name!)?.[1];
      if (!block || x < a.x0 - near || x > a.x1 + near || z < a.z0 - near || z > a.z1 + near) continue;
      const r = a.b.outer;
      for (let i = 0, n = r.length; i < n; i += 2) {
        const ax = r[i]!, az = r[i + 1]!, dx = r[(i + 2) % n]! - ax, dz = r[(i + 3) % n]! - az;
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
        const d = Math.hypot(x - ax - dx * t, z - az - dz * t);
        if (d < near) { near = d; at = block; }
      }
    }
    return at ? { name: '學生宿舍', detail: `${at}棟` } : { name: '雲科校園', detail: '' };
  };
  let introPending = false;
  // --- Navigation upkeep: trim the guide as the player walks, reroute when far off it, arrive.
  let lastNavCheck = 0;
  let lastReroute = -Infinity;
  const NAV_ARRIVE = 3, NAV_OFF_ROUTE = 15;
  /** The route to a goal from where the player stands; the road race follows the roads instead. */
  type NavGoal = { name: string; x: number; y?: number; z: number };
  const planRoute = (x: number, z: number, wanted: NavGoal): NavRoute => {
    const to = staffDetour(x, z, wanted); // 學人宿舍只出不進：帶到門口
    // 路跑: the course itself (what the cones fence off), not another way to the same checkpoint.
    const course = navRoads ? story.raceLeg(to.x, to.z) : null;
    const path = course ? pathAhead(course, x, z) : navRoute(x, z, to.x, to.z), leg: number[] = [];
    for (let i = 0; i < path.length; i += 2) leg.push(path[i]!, moundAt(path[i]!, path[i + 1]!), path[i + 1]!);
    return { leg, via: null, rest: [], path, partial: false };
  };
  const showRoute = (nav: NavGoal, r: NavRoute, x: number, z: number): void => {
    actions.setNav({ name: nav.name, x: nav.x, z: nav.z, ...(nav.y === undefined ? {} : { y: nav.y }), path: r.path, leg: r.leg, via: r.via, rest: r.rest, partial: r.partial, remaining: progressOn(r.path, x, z).remaining });
    navLine.set(r.leg);
    lastReroute = time;
  };
  /** A route being worked out, a few milliseconds per frame so the game does not stop for it; and where it starts. */
  let routing: { goal: NavGoal; x: number; y: number; z: number; at: number } | null = null;
  const ROUTE_MS = 4;
  const startRoute = (goal: NavGoal): void => {
    const x = Transform.x[eid]!, y = Transform.y[eid]!, z = Transform.z[eid]!;
    if (navRoads) { routing = null; showRoute(goal, planRoute(x, z, goal), x, z); return; }
    routing = { goal, x, y, z, at: time };
    const to = staffDetour(x, z, goal);
    navigator.begin({ x, y, z }, to.y === undefined ? { x: to.x, z: to.z } : { x: to.x, y: to.y, z: to.z }, story.courseTo(goal.x, goal.z));
  };
  const workOnRoute = (): void => {
    if (!routing) return;
    const { goal } = routing, nav = gameStore.getState().nav;
    // Ended, or already there.
    if (!nav || nav.x !== goal.x || nav.z !== goal.z || nav.y !== goal.y) { routing = null; return; }
    const r = navigator.advance(time - routing.at > 1 ? ROUTE_MS * 2 : ROUTE_MS);
    if (r === undefined) return;
    const x = Transform.x[eid]!, y = Transform.y[eid]!, z = Transform.z[eid]!;
    // Taken elsewhere meanwhile (stairs, a lift, a teleport): again from here. Not for having run on along the way it found:
    // a long route takes seconds, and one that started over every 15 m never came to an end while running.
    const moved = Math.hypot(x - routing.x, z - routing.z) > 15;
    if (Math.abs(y - routing.y) > 1.6 || (moved && !(r && nearestOnLeg(r.leg, x, y, z).off < 8))) { startRoute(goal); return; }
    routing = null;
    showRoute(goal, r ?? planRoute(x, z, goal), x, z);
  };
  const updateNav = (now: number, x: number, z: number): void => {
    const nav = gameStore.getState().nav;
    if (!nav || now - lastNavCheck < 0.3) return;
    lastNavCheck = now;
    if (!nav.leg.length) return; // its first route is still being worked out
    const y = Transform.y[eid]!;
    const indoors = navigator.indoors(nav);
    const left = nav.via || navRoads ? Infinity : legLength(legAhead(nav.leg, x, y, z)) + nearestOnLeg(nav.leg, x, y, z).off;
    // Arrived: near it, on its floor, and (indoors) past the walls in between.
    // Or at the end of the line, when the goal itself is shut off (a locked room, a closed building).
    if (left < 1.5 || (Math.hypot(nav.x - x, nav.z - z) < NAV_ARRIVE && Math.abs((nav.y ?? moundAt(nav.x, nav.z)) - y) < 2 && (navRoads || left < (indoors ? 1.8 : NAV_ARRIVE + 2)))) {
      actions.setNav(null);
      navLine.set(null);
      actions.toast(`🏁 已抵達 ${nav.name}`);
      audio.play('coin');
      return;
    }
    // Off the line (closer rules indoors), on another floor (stairs, lift, a door), or the goal's building has loaded.
    const here = nearestOnLeg(nav.leg, x, y, z);
    const floorChanged = here.dy > 1.6 && !navRoads;
    if (floorChanged) {
      // Up or down as told: on with the next stretch at once (working it all out again took seconds, with 「下樓」 still showing).
      const k = nav.rest.findIndex((l) => { const p = nearestOnLeg(l.pts, x, y, z); return p.off < 4 && p.dy < 1.6; });
      if (k >= 0) { routing = null; showRoute(nav, routeOf(nav.rest.slice(k), nav.partial), x, z); return; }
    }
    const stray = here.off > (navRoads ? NAV_OFF_ROUTE : navigator.indoors({ x, y, z }) ? 2.5 : 6);
    const blocked = !navRoads && !navigator.holds(nav.leg); // steps or a terrace that loaded just now
    // The old line stays until the new one is ready.
    if (!routing && (blocked || (floorChanged && now - lastReroute > 0.5) || ((stray || (nav.partial && indoors)) && now - lastReroute > 2))) startRoute(nav);
    const prog = progressOn(nav.path, x, z);
    actions.setNavRemaining(prog.remaining + prog.off);
    navLine.set(legAhead(nav.leg, x, y, z));
  };
  let areaKey: string | null = null;
  let lastAreaCheck = 0;
  const areaShownAt = new Map<string, number>();
  const AREA_REPEAT_S = 20;
  const updateArea = (now: number, x: number, y: number, z: number): void => {
    if (now - lastAreaCheck < 0.25) return;
    lastAreaCheck = now;
    const area = areaAt(x, y, z), place = placeAt(x, y, z, area);
    actions.setPlace(place.name, place.detail);
    if (introPending) {
      introPending = false;
      areaKey = area?.key ?? null;
      if (area) areaShownAt.set(area.key, now);
      actions.showArea(area?.title ?? '國立雲林科技大學', area ? area.subtitle : '雲寶寶上學趣');
      return;
    }
    const key = area?.key ?? null;
    if (key === areaKey) return;
    areaKey = key;
    if (!area || now - (areaShownAt.get(area.key) ?? -Infinity) < AREA_REPEAT_S) return;
    areaShownAt.set(area.key, now);
    actions.showArea(area.title, area.subtitle);
  };

  /**
   * Waits for the floor under a saved spot (an upper storey streams in); null if it never comes.
   * `open`: under the sky, where after a moment the ground further down does too (saved in a jump).
   */
  const awaitFloor = async (x: number, y: number, z: number, open: boolean): Promise<number | null> => {
    const ray = new RAPIER.Ray({ x, y: y + 1, z }, { x: 0, y: -1, z: 0 });
    for (const start = performance.now(), deadline = start + FLOOR_WAIT_MS; performance.now() < deadline;) {
      const hit = physics.castRay(ray, open && performance.now() - start > 2500 ? 40 : 2.5, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, colliders[eid]);
      if (hit) return y + 1 - hit.timeOfImpact;
      await new Promise((r) => window.setTimeout(r, 100));
    }
    return null;
  };

  /** A door opened or closed with E: its prompt already names what E does next. */
  const doorSound = (door: { prompt: string }): void => audio.foley?.door('swing', door.prompt.includes('關門'));

  /** Counts moves that wait for the world to load: one that has been overtaken (you quit, another account's game began) is dropped. */
  let moveId = 0;
  /** Off the chair, bed or bike and out of any game, wherever that was: before the player is put somewhere else for good. */
  const letGo = (): void => {
    moveId++;
    if (streamAt) { streamAt = null; actions.setFading(false); }
    seat = null;
    lyingDrop = 0;
    knock = null;
    boarding = null;
    bikes.dismount();
    playground?.cancel();
    sports.cancel();
    window.clearTimeout(checkpointTimer);
  };

  const handleCommand = (cmd: GameCommand): void => {
    switch (cmd.type) {
      case 'loadSave': {
        introPending = true;
        actions.setNav(null);
        navLine.set(null);
        letGo();
        story.resume();
        const save = loadProgress();
        if (!save) return;
        actions.restoreProgress(save);
        bikes.resetFormula();
        clockSeconds = save.gameMinutes - START_MINUTES;
        streamAt = save;
        actions.setFading(true);
        const id = moveId;
        void env.loadAround(save.x, save.z).then(() => awaitFloor(save.x, Math.max(save.y, save.y < -0.5 ? -Infinity : moundAt(save.x, save.z)), save.z, save.y > -0.5 && !insideBuilding(save.x, save.z))).then((floor) => {
          if (id !== moveId) return;
          // An indoor spot saved under an older interior layout may now be inside a wall: use the respawn point.
          const stale = save.layout !== INTERIOR_LAYOUT && insideBuilding(save.x, save.z);
          const shut = constructionAreas.some((a) => inRing(save.x, save.z, a));
          // It cannot be stood on: the open ground nearest to it, not all the way back to the dorm room (whose rooms lie underground).
          const near = (): { x: number; y: number; z: number; facing: number } => {
            if (save.y < -0.5) return spawnPoint();
            const t = safeTeleportTarget(campus, save.x, save.z, constructionAreas);
            return { x: t.x, y: groundHeightAt(t.x, t.z), z: t.z, facing: save.facing };
          };
          const p = floor === null || stale || shut ? near() : { x: save.x, y: floor, z: save.z, facing: save.facing };
          teleport(p.x, p.y, p.z, p.facing);
          renderSyncSystem(world, 1);
          rig.snap(readFocus(), p.facing + Math.PI);
          streamAt = null;
          actions.setFading(false);
          if (shut) actions.toast('存檔的地點正在施工，已移到旁邊（金錢與物品保留）');
          else if (floor === null) actions.toast('存檔位置載入失敗，已移到附近');
          else if (stale) actions.toast('室內格局已更新，已移到附近（金錢與物品保留）');
        });
        return;
      }
      case 'navigate': {
        const px = Transform.x[eid]!, pz = Transform.z[eid]!;
        navRoads = !!cmd.roads;
        // The goal at once; the way there as soon as it is worked out.
        actions.setNav({ name: cmd.name, x: cmd.x, z: cmd.z, ...(cmd.y === undefined ? {} : { y: cmd.y }), path: [px, pz, px, pz], leg: [], via: null, rest: [], partial: false, remaining: Math.hypot(cmd.x - px, cmd.z - pz) });
        navLine.set(null);
        startRoute(cmd);
        if (!cmd.quiet) actions.toast(`開始導航：${cmd.name}`);
        return;
      }
      case 'stopNav':
        actions.setNav(null);
        navLine.set(null);
        actions.toast('已結束導航');
        return;
      case 'leaveRace':
        if (playground?.racing) {
          playground.cancel();
          actions.toast('已離開計時賽');
        }
        return;
      case 'newGame':
        try { localStorage.removeItem(CHECKPOINT_KEY); } catch { /* private mode */ }
        introPending = true;
        actions.setNav(null);
        navLine.set(null);
        clockSeconds = 0;
        letGo();
        bikes.resetFormula();
        teleport(spawn.x, spawn.y, spawn.z, spawn.facing);
        renderSyncSystem(world, 1);
        rig.snap(readFocus(), spawn.facing + Math.PI);
        story.restart();
        return;
      case 'punch':
        throwPunch();
        return;
      case 'checkpoint': {
        bikes.dismount();
        playground?.cancel();
        sports.cancel();
        if (seat) standUp();
        knock = null;
        const p = loadCheckpoint() ?? spawn;
        teleport(p.x, p.y < -0.5 ? p.y : Math.max(p.y, moundAt(p.x, p.z)), p.z, p.facing);
        renderSyncSystem(world, 1);
        rig.snap(readFocus(), p.facing + Math.PI);
        actions.toast('↩️ 回到上一個紀錄點');
        return;
      }
      case 'toStart':
      case 'respawn': {
        if (cmd.type === 'toStart') afterEffects.clear();
        letGo();
        const p = cmd.type === 'toStart' ? spawn : spawnPoint();
        teleport(p.x, p.y, p.z, p.facing);
        renderSyncSystem(world, 1);
        rig.snap(readFocus(), p.facing + Math.PI);
        return;
      }
      case 'leaveSport':
        if (sports.active) {
          sports.cancel();
          actions.toast('已結束小遊戲');
        }
        return;
      case 'cameraLook':
        phoneCam.look(cmd.dx, cmd.dy);
        return;
      case 'photo': {
        const obj = objects[eid];
        if (!obj) return;
        const st = gameStore.getState();
        const m = st.gameMinutes;
        const label = `第 ${Math.floor(m / 1440) + 1} 天 ${String(Math.floor((m % 1440) / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
        audio.play('click');
        void phoneCam.capture(obj.position, model.root, st.cameraSelfie, st.cameraZoom).then(async (blob) => {
          if (!blob) return;
          await addPhoto(blob, label);
          actions.bumpAlbum();
          actions.toast('已存到相簿');
          storyEvents.photo(st.cameraSelfie);
        });
        return;
      }
      case 'teleport': {
        // Fade out, stream the destination in, land on a safe spot, fade back in.
        // Off-campus targets land just inside the boundary instead.
        const inside = env.clampInsideCampus(cmd.x, cmd.z);
        const target = safeTeleportTarget(campus, inside.x, inside.z, constructionAreas);
        bikes.dismount();
        playground?.cancel();
        sports.cancel();
        actions.setFading(true);
        streamAt = { x: target.x, y: 0, z: target.z };
        const id = ++moveId;
        void Promise.all([env.loadAround(target.x, target.z), new Promise((r) => window.setTimeout(r, 300))]).then(() => {
          if (id !== moveId) return;
          physics.step(); // register the destination's colliders before the ground ray
          teleport(target.x, groundHeightAt(target.x, target.z), target.z);
          renderSyncSystem(world, 1);
          rig.snap(readFocus(), rig.yaw);
          streamAt = null;
          actions.setFading(false);
          actions.toast(target.outsideOf ? `已傳送到 ${cmd.label}（${target.outsideOf} 外側）` : `已傳送到 ${cmd.label}`);
        });
        return;
      }
      case 'useItem': {
        const item = gameStore.getState().inventory[cmd.slot]?.id;
        if (item === 'broom' || item === 'mop') {
          // Put it down on the floor in front of you.
          const yaw = Transform.rotY[eid]!;
          const fx = Transform.x[eid]! + Math.sin(yaw) * 0.8, fz = Transform.z[eid]! + Math.cos(yaw) * 0.8;
          toolProps.drop(item, fx, Transform.y[eid]!, fz, yaw + Math.PI / 2);
          actions.consumeItem(cmd.slot);
          actions.toast(`放下${ITEMS[item].name}`);
          if (gameStore.getState().modal === 'inspect') api.closeModal();
          return;
        }
        useItem(cmd.slot, api);
        if (item && FOOD.has(item)) storyEvents.eat(item);
        if (item === 'poop') afterEffects.poop();
        if (item === 'condom') afterEffects.condom();
        if (item === 'studentCard') actions.toast(`🪪 ${playerName()}　學號 ${studentId(storyStore.getState().progress.studentNo)}\n國立雲林科技大學・${department()}`);
        return;
      }
      case 'storyGuide':
        story.guide();
        return;
      case 'setClock': {
        const day = Math.floor(gameStore.getState().gameMinutes / 1440);
        const m = day * 1440 + cmd.minuteOfDay;
        clockSeconds = m - START_MINUTES;
        actions.setGameMinutes(m);
        return;
      }
      case 'storyAdmin':
        if (cmd.op === 'jump') story.jump(cmd.day, cmd.step);
        else if (cmd.op === 'complete') story.completeStep();
        else story.restart();
        return;
      case 'interact': {
        if (bikes.ridden >= 0) {
          if (performance.now() < vehicleLock) return;
          vehicleLock = performance.now() + BIKE.switchDelay * 1000;
          const slot = bikes.parkSlot();
          if (slot >= 0) {
            const at = bikes.park(slot);
            teleport(at.x, at.y, at.z, at.yaw);
            renderSyncSystem(world, 1);
            audio.play('click');
            actions.toast('🚲 腳踏車停好了');
            return;
          }
          if (bikes.riddenKind === 'formula') {
            const car = bikes.pose(bikes.ridden), y = Transform.y[eid]!;
            for (const side of [-1.32 * FORMULA_SCALE, 1.32 * FORMULA_SCALE]) {
              const x = car.x + Math.cos(car.yaw)*side, z = car.z - Math.sin(car.yaw)*side;
              if (!insideBuilding(x,z) && !inPit(x,z) && freeAt(x,y,z)) {
                teleport(x,y,z,car.yaw);
                renderSyncSystem(world,1);
                break;
              }
            }
          }
          bikes.dismount();
          return;
        }
        if (seat) { tryStandUp(); return; }
        if (knock) return;
        const secret = nearbySecret();
        if (secret === 'cube') {
          if (actions.giveItem('poop')) {
            storyEvents.toiletTreasure();
            actions.toast('撿到大便');
          } else actions.toast('背包滿了');
          return;
        }
        if (secret === 'hand') {
          storyEvents.lakeSenior();
          return;
        }
        const guarded = staffGuard.near(Transform.x[eid]!, Transform.y[eid]!, Transform.z[eid]!);
        if (guarded === 'card') {
          const got = actions.giveItem('teacherCard');
          actions.toast(got ? '🪪 撿到一張教師執照！不知道是哪位教授忘在這裡的……' : '背包滿了');
          audio.play(got ? 'coin' : 'close');
          return;
        }
        if (guarded === 'guard') { talkToGuard(); return; }
        if (nearFormulaKey()) {
          actions.toast(actions.giveItem('formulaKey') ? '怎麼有車鑰匙？' : '背包滿了');
          return;
        }
        const target = nearestTarget();
        if (target?.id === 'activity-centre:cooperative') {
          actions.setShop({title:'田大哥・員生消費合作社',menu:'cooperative',items:STALL_MENUS.cooperative});
          api.openModal('shop');
          return;
        }
        if(target?.id==='activity-centre:A6:ice'){
          const received=actions.giveItem('iceCube');
          actions.toast(received?'取得冰塊 ×1':'背包已滿');audio.play(received?'click':'close');return;
        }
        if(target?.id==='activity-centre:A6:tissue'||target?.id==='activity-centre:A6:condoms'){
          const menu=target.id.endsWith(':tissue')?'tissue':'condoms';
          actions.setShop({title:menu==='tissue'?'衛生紙販賣機':'保險套販賣機',items:STALL_MENUS[menu],menu});
          api.openModal('shop');return;
        }
        if (target?.id===healthCenter.scaleId){
          actions.toast(measureMascot());audio.play('click');return;
        }
        if (target?.id.includes(':stall:')) {
          const [buildingId, , levelId, index] = target.id.split(':');
          const stall = buildingById(buildingId ?? '')?.source.floors[levelId ?? '']?.stalls?.[Number(index)];
          if (stall?.menu) {
            actions.setShop({ title: stall.name, items: STALL_MENUS[stall.menu], menu: stall.menu });
            api.openModal('shop');
          }
          return;
        }
        if (target?.id.includes(':vending:')) {
          actions.setShop({ title: '自動販賣機', items: STALL_MENUS.vending, menu: 'vending' });
          api.openModal('shop');
          return;
        }
        if (target?.id.startsWith('mgmt-glass:')) { // 管理學院中央穿廊的玻璃門
          if (mgmtEntrance.toggle(target.id)) doorSound(target);
          return;
        }
        if (target?.id.includes(':door:')) {
          const [buildingId, index] = target.id.split(':door:');
          const refused = buildingById(buildingId ?? '')?.toggleDoor(Number(index), (room) => story.roomGate(buildingId ?? '', room));
          if (refused) {
            actions.toast(refused);
            audio.play('close');
          } else doorSound(target);
          return;
        }
        if (target?.id.startsWith('tool:')) {
          const tool = toolProps.take(target.id);
          if (tool) {
            if (actions.hasItem(tool)) { toolProps.drop(tool, target.x, target.y, target.z, 0); actions.toast(`你已經拿著${ITEMS[tool].name}了`); }
            else if (actions.giveItem(tool)) { actions.toast(`🧹 拿起${ITEMS[tool].name}（快捷欄選它就拿在手上，背包裡使用＝放下）`); audio.play('click'); }
            else { toolProps.drop(tool, target.x, target.y, target.z, 0); actions.toast('背包滿了'); }
          }
          return;
        }
        if (target?.id.startsWith('dormYard:card:')) {
          // 學生宿舍C 大門讀卡機（使用者 2026-12-03：刷學生證才能進，要是自己的）：刷的是快捷欄選著的那張卡。
          const st = gameStore.getState(), held = st.inventory[st.hotbarIndex]?.id;
          if (held === 'studentCard') {
            dormYard.unlock(Number(target.id.split(':')[2]));
            actions.toast('嗶！學生證感應成功');
            audio.play('click');
          } else if (held === 'lostCard') {
            actions.toast('🚫 嗶嗶——這不是你的學生證，刷不開');
            audio.play('close');
          } else {
            actions.toast(actions.hasItem('studentCard') ? '🪪 先在快捷欄選你的學生證，再按 E 刷卡' : '🚫 需要你的學生證才能進宿舍');
            audio.play('close');
          }
          return;
        }
        if (target?.id === 'dormC-wardrobe') {
          story.openWardrobe();
          return;
        }
        if (target?.id.startsWith('dormC-room:') && unit && unitBuilding) {
          // 學生宿舍C bedroom door: fade, then stand inside the bedroom by its door (or back in the corridor), facing on.
          const [, way, index] = target.id.split(':');
          const d = unit.roomDoors[Number(index)];
          if (!d || gameStore.getState().fading) return;
          const entering = way === 'in';
          audio.foley?.door('swing', true);
          actions.setFading(true);
          window.setTimeout(() => {
            const [x, z] = entering
              ? unitBuilding.planToWorld(d.inside[0], d.inside[1] - 1.7)
              : unitBuilding.planToWorld(d.at[0] + d.out[0] * 1.7, d.at[1] + d.out[1] * 1.7);
            const facing = unitBuilding.planFacing(entering ? [0, -1] : d.out);
            teleport(x, entering ? DORM_C_ROOMS_FLOOR : DORM_C_UNIT_FLOOR, z, facing);
            renderSyncSystem(world, 1);
            rig.snap(readFocus(), facing + Math.PI);
            actions.setFading(false);
            takeCheckpoint();
            audio.foley?.door('swing', false);
          }, 300);
          return;
        }
        if (target?.id === 'dormC-unit:leave') {
          dormUnitTravel(false);
          return;
        }
        if (target?.id.includes(':stairs:')) {
          // Stair curtain: fade out, arrive in front of the curtain on the other floor, fade back in.
          const [buildingId, index] = target.id.split(':stairs:');
          const building = buildingById(buildingId ?? '');
          const portal = building?.stairPortals[Number(index)];
          if (!building || !portal || gameStore.getState().fading) return;
          actions.setFading(true);
          window.setTimeout(() => {
            const [x, z] = building.planToWorld(portal.to[0], portal.to[2]);
            const facing = building.planFacing(portal.facing);
            teleport(x, portal.to[1], z, facing);
            renderSyncSystem(world, 1);
            rig.snap(readFocus(), facing + Math.PI);
            actions.setFading(false);
            takeCheckpoint();
            actions.toast(`${portal.level} 到了`);
          }, 350);
          return;
        }
        if (!target && !sports.active && bikes.ridden < 0) {
          const used = story.interact(storyFrame);
          if (used === 'done') return;
          if (used === 'hilife') {
            actions.setShop({ title: '萊爾富 Hi-Life', items: STALL_MENUS.hilife, menu: 'hilife' });
            api.openModal('shop');
            return;
          }
        }
        if (!target && !sports.active && sports.prompt(Transform.x[eid]!, Transform.y[eid]!, Transform.z[eid]!)) {
          if (gameStore.getState().countdown) return;
          // Big 3-2-1 first; the game (and its clock) starts on 開始！ from where E was pressed.
          const sx = Transform.x[eid]!, sy = Transform.y[eid]!, sz = Transform.z[eid]!;
          actions.startCountdown(() => {
            const p = sports.start(sx, sy, sz);
            if (p) {
              teleport(p.x, moundAt(p.x, p.z), p.z, p.facing);
              renderSyncSystem(world, 1);
              rig.snap(readFocus(), p.facing + Math.PI);
            }
          });
          return;
        }
        if (sports.active) return;
        if (!target && playground?.canStart(Transform.x[eid]!, Transform.z[eid]!)) {
          const p = playground.start(gameStore.getState().tester.enabled);
          teleport(p.x, 0, p.z, p.facing);
          renderSyncSystem(world, 1);
          rig.snap(readFocus(), p.facing + Math.PI);
          return;
        }
        if (playground?.racing) return;
        if (story.racing && bikes.nearest(Transform.x[eid]!, Transform.y[eid]!, Transform.z[eid]!) >= 0 && !nearestSeat()) {
          actions.toast('🚫 路跑進行中，禁止騎乘任何車輛！');
          return;
        }
        // Take a cyclist's bike (they end up on foot, shouting).
        if (!target && performance.now() >= vehicleLock && Transform.y[eid]! < 1.5) {
          const robbed = traffic.robCyclist(Transform.x[eid]!, Transform.z[eid]!, ROB_REACH);
          if (robbed) {
            const i = bikes.spawnAt(robbed.x, robbed.z, robbed.yaw);
            if (!mountVehicle(i)) return;
            storyEvents.robBike();
            audio.play('robbed');
            return;
          }
        }
        if (!target) {
          const st = nearestSeat();
          if (st && !sports.active) { sitOn(st); return; }
          const bike = bikes.nearest(Transform.x[eid]!, Transform.y[eid]!, Transform.z[eid]!);
          if (bike >= 0) {
            if (performance.now() < vehicleLock) return;
            const b = bikes.pose(bike);
            if (bikes.kindOf(bike) === 'formula') {
              if (!actions.hasItem('formulaKey')) {
                actions.toast('啊!需要車鑰匙才能啟動(車鑰匙會不會在活動中心裡遺失呢?)');
                return;
              }
              const inOffice = Math.hypot(b.x-carX,b.z-carZ) < .1 && Transform.y[eid]! < -1;
              const x = inOffice ? startX : b.x - Math.sin(b.yaw)*FORMULA_SEAT_OFFSET;
              const z = inOffice ? startZ : b.z - Math.cos(b.yaw)*FORMULA_SEAT_OFFSET;
              const y = inOffice ? .09 : Transform.y[eid]!;
              teleport(x,y,z,b.yaw);
              bikes.mount(bike);
              vehicleLock = performance.now() + BIKE.switchDelay * 1000;
              bikes.update(0,x,y,z,b.yaw,0);
              renderSyncSystem(world,1);
              rig.snap(readFocus(), b.yaw+Math.PI);
              audio.play('click');
              return;
            }
            if (!mountVehicle(bike)) return;
          }
          return;
        }
        const building = target ? buildingById(target.id.split(':elevator:')[0] ?? '') : undefined;
        if (!target || !building) return;
        const src = building.source;
        const current = target.id.split(':elevator:')[1] ?? '1F';
        const directory = new Map(src.directory.map((d) => [d.level, d.items.join('、')]));
        actions.setElevator({
          building: src.id,
          title: src.name,
          current,
          levels: src.levels.map((l) => ({
            id: l.id,
            enabled: l.built && l.elevator !== false,
            note: !l.built
              ? `建置中 · ${directory.get(l.id) ?? ''}`
              : l.elevator === false
                ? `電梯不停靠，請走樓梯 · ${directory.get(l.id) ?? ''}`
                : (directory.get(l.id) ?? ''),
          })),
        });
        api.openModal('elevator');
        return;
      }
      case 'elevatorTo': {
        const building = buildingById(cmd.building);
        if (!building) return;
        const level = building.source.levels.find((l) => l.id === cmd.level);
        const landing = building.source.floors[cmd.level]?.elevator;
        const current = gameStore.getState().elevator?.current;
        if (!level?.built || !landing) {
          actions.toast(`${cmd.level} 尚在建置中`);
          return;
        }
        if (cmd.level === current) {
          actions.toast(`您已在 ${cmd.level}`);
          return;
        }
        // Fade out, move to the landing of the chosen floor, fade back in.
        actions.setFading(true);
        window.setTimeout(() => {
          const [x, z] = building.planToWorld(landing.landing[0], landing.landing[1]);
          const facing = building.planFacing(landing.facing);
          teleport(x, level.elevation, z, facing);
          renderSyncSystem(world, 1);
          rig.snap(readFocus(), facing + Math.PI);
          actions.setFading(false);
          actions.toast(`${cmd.level} 到了`);
        }, 350);
        return;
      }
    }
  };

  // Over a basement the campus ground collider is ignored; the basement's own top slab takes over.
  const groundHandle = env.groundCollider.handle;
  const groundFilter = (c: { handle: number }): boolean =>
    c.handle !== groundHandle || !(library.isOverBasement(Transform.x[eid]!, Transform.z[eid]!) || activity?.isOverBasement(Transform.x[eid]!, Transform.z[eid]!) || !!court?.contains(Transform.x[eid]!, Transform.z[eid]!) || dormPit.contains(Transform.x[eid]!, Transform.z[eid]!) || gPit.contains(Transform.x[eid]!, Transform.z[eid]!) || lowGround.contains(Transform.x[eid]!, Transform.z[eid]!) || lakeBank.contains(Transform.x[eid]!, Transform.z[eid]!) || !!pondAt(Transform.x[eid]!, Transform.z[eid]!));

  const cameraFilter = (c: { handle: number }): boolean =>
    !cameraTransparentHandles.has(c.handle) && groundFilter(c) && !env.isBoundaryCollider(c.handle);

  /** The lists of things to press E at, put together again only when the buildings change (each list keeps itself up to date). */
  let interactLists: readonly (readonly Interactable[])[] = [], interactOf: readonly HandBuiltBuilding[] | null = null;
  const interactables = (): readonly (readonly Interactable[])[] => {
    const all = buildings();
    if (all !== interactOf) {
      interactOf = all;
      interactLists = [...all.map((b) => b.interactables), toolProps.interactables, dormYard.interactables];
    }
    return interactLists;
  };
  const nearestInteractable = (): Interactable | null => {
    let best: Interactable | null = null;
    let bestD = Infinity;
    for (const list of interactables()) for (const it of list) {
      const d = Math.hypot(Transform.x[eid]! - it.x, Transform.z[eid]! - it.z);
      if (d < it.radius && d < bestD && Math.abs(Transform.y[eid]! - it.y) < 1.5) {
        best = it;
        bestD = d;
      }
    }
    return best;
  };

  /** How far (x, z) is, counted up to three times as far when it is behind the view: what you look at comes first. */
  const pointing = (x: number, z: number): number => {
    const dx = x - Transform.x[eid]!, dz = z - Transform.z[eid]!, l = Math.hypot(dx, dz);
    return l < 0.01 ? 0 : l * (2 + (dx * Math.sin(rig.yaw) + dz * Math.cos(rig.yaw)) / l);
  };
  /** What E works on. Someone to talk to beats a door that is further off or less in view (使用者 2026-12-29：對話、開門搶按鍵).
   * At lunch time not 學生餐廳's counters, where you queue first (the story's prompt). */
  const nearestTarget = (): Interactable | null => {
    const t = nearestInteractable();
    if (!t || (story.mustQueue && t.id.includes(':stall:'))) return null;
    if (sports.active || bikes.ridden >= 0) return t;
    const who = story.talkSpot(storyFrame);
    return who && pointing(who.x, who.z) <= pointing(t.x, t.z) ? null : t;
  };

  // --- Store → engine bindings (settings, input gating) --------------------------------------
  const applyResolution = (): void => {
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, RENDER.maxPixelRatio) * gameStore.getState().settings.renderScale * (autoResolution?.factor ?? 1));
    renderer.setSize(viewWidth(), viewHeight(), false);
  };
  /** Phones and tablets only: fewer pixels while frames stay slow. */
  const autoResolution = isTouchDevice() ? createAutoResolution(() => applyResolution()) : null;
  const applySettings = (st: Settings): void => {
    applyResolution();
    env.setShadowQuality(st.shadows);
    audio.setVolumes(st.masterVolume, st.sfxVolume, st.musicVolume);
  };
  /** Background music (使用者 2026-12-22：新手教學後開始無限重複播放；遇到劇情時暫停): from the end of the tutorial on, the pause
   *  menu included. Paused through story scenes, mini-games and lectures. 路跑 has its own track, from the start to the finish. */
  const syncMusic = (): void => {
    const { phase } = gameStore.getState(), { enabled, progress, scene, live } = storyStore.getState();
    const inGame = phase === 'playing' || phase === 'paused', running = inGame && !!live.race;
    const inStory = (scene !== null && scene.kind !== 'wardrobe') || !!live.lecture;
    audio.music('bgm', !inGame || (enabled && !tutorialOver(progress.day, progress.step)) ? 'off' : running || inStory ? 'ready' : 'on');
    const exam = examHud.getState(), sitting = inGame && scene?.kind === 'exam', peeking = sitting && exam.live && exam.phone > 0.3;
    // 考試：the music drops away under your heartbeat while the phone is out.
    audio.music('exam', sitting ? (exam.live ? 'on' : 'ready') : 'off');
    audio.duck('exam', peeking ? 0.22 : 1);
    audio.heart(peeking ? exam.danger : null);
    audio.music('run', running ? 'on' : inGame && enabled && progress.day === 3 ? 'ready' : 'off');
  };
  syncMusic();
  const stopMusicSync = [gameStore.subscribe(syncMusic), storyStore.subscribe(syncMusic), examHud.subscribe(syncMusic)];
  const applyDebugVisibility = (st: GameState): void => {
    debugEl.style.display = st.settings.showDebug && st.phase === 'playing' ? '' : 'none';
  };
  const applyInputGate = (st: GameState): void => {
    // You can walk about while taking pictures (使用者：拍照時角色可以移動).
    input.setEnabled(st.phase === 'playing' && (st.modal === 'none' || st.modal === 'camera') && st.mapMode === 'mini');
    input.setDragLook(st.lookMode === 'drag');
  };
  applySettings(gameStore.getState().settings);
  applyInputGate(gameStore.getState());
  applyDebugVisibility(gameStore.getState());
  /** Stores the current progress, unless the character's position isn't a real one right now. */
  const saveNow = (): void => {
    const st = gameStore.getState();
    if (streamAt || st.fading || st.tester.fly || st.tester.noclip || Transform.y[eid]! < -40) return;
    // Seated or in bed: beside it, where you would get up.
    const at = seat ? { x: seat.standX, y: seat.standY, z: seat.standZ } : { x: Transform.x[eid]!, y: Transform.y[eid]!, z: Transform.z[eid]! };
    if (![at.x, at.y, at.z, Transform.rotY[eid]!].every(Number.isFinite)) return; // would make the save unreadable
    saveProgress({
      coins: st.coins,
      gameMinutes: st.gameMinutes,
      inventory: st.inventory,
      hotbarIndex: st.hotbarIndex,
      ...at,
      facing: Transform.rotY[eid]!,
      layout: INTERIOR_LAYOUT,
    });
    actions.setHasSave(true);
  };
  const saveIfPlaying = (): void => {
    if (gameStore.getState().phase === 'playing') saveNow();
  };
  const onVisibility = (): void => {
    if (document.visibilityState === 'hidden') saveIfPlaying();
  };
  // Capturing: before the cloud save's own listeners, which upload what has been stored by then.
  window.addEventListener('pagehide', saveIfPlaying, true);
  document.addEventListener('visibilitychange', onVisibility, true);
  // Another window or app in front: saved as well.
  window.addEventListener('blur', saveIfPlaying);
  /** Closing or reloading the tab during a game: saved, and the browser asks first (its own words, a page cannot choose them). */
  const onBeforeUnload = (e: BeforeUnloadEvent): void => {
    if (gameStore.getState().phase === 'menu' || gameStore.getState().phase === 'loading') return;
    saveIfPlaying();
    e.preventDefault();
    e.returnValue = '進度可能會消失'; // older browsers want a value
  };
  window.addEventListener('beforeunload', onBeforeUnload);

  const unsubscribe = gameStore.subscribe((st, prev) => {
    if (prev.phase === 'playing' && st.phase !== 'playing') saveNow(); // before quitting moves the player
    if (st.settings.renderScale !== prev.settings.renderScale) autoResolution?.reset();
    if (st.inventory !== prev.inventory) syncCube();
    if (st.inventory !== prev.inventory) formulaKey.visible = !actions.hasItem('formulaKey');
    if (st.settings !== prev.settings) applySettings(st.settings);
    if (st.ambient !== prev.ambient) applyAmbient(st.ambient);
    if (st.settings !== prev.settings || st.phase !== prev.phase) applyDebugVisibility(st);
    if (st.phase !== prev.phase || st.modal !== prev.modal || st.lookMode !== prev.lookMode || st.mapMode !== prev.mapMode) applyInputGate(st);
  });
  const onCanvasClick = (): void => api.relock();
  canvas.addEventListener('click', onCanvasClick);
  // Left click (mouse captured): use the item in the selected hotbar slot (使用者：道具欄的道具可以用滑鼠左鍵使用).
  // In drag-to-look mode the mouse is never captured: a quick click (no drag) uses it instead.
  let clickStart: { x: number; y: number; t: number } | null = null;
  const useHeld = (): void => {
    const st = gameStore.getState();
    if (st.phase === 'playing' && st.modal === 'none' && storyStore.getState().live.race) { storyEvents.raceSlot(0); return; }
    if (st.phase !== 'playing' || st.modal !== 'none' || st.mapMode !== 'mini' || st.sport) return;
    if (!st.inventory[st.hotbarIndex]) { throwPunch(); return; }
    dispatch({ type: 'useItem', slot: st.hotbarIndex });
  };
  /** Clicking a 社團博覽會 booth (screen centre when the mouse is captured) plays its game. */
  const boothRay = new Raycaster();
  boothRay.far = 8;
  const clickBooth = (e: { clientX: number; clientY: number }): boolean => {
    const st = gameStore.getState();
    if (st.phase !== 'playing' || st.modal !== 'none') return false;
    const r = canvas.getBoundingClientRect();
    const ndc = lock.isLocked() ? new Vector2(0, 0) : new Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    boothRay.setFromCamera(ndc, camera);
    boothRay.far = 8 + camera.position.distanceTo(new Vector3(Transform.x[eid]!, Transform.y[eid]!, Transform.z[eid]!));
    const hits = boothRay.intersectObject(story.booths, true);
    const id = boothOf(hits[0]?.object ?? null);
    if (!id) return false;
    story.clickBooth(id);
    return true;
  };
  const onCanvasDown = (e: MouseEvent): void => {
    if (e.button !== 0) return;
    if (lock.isLocked()) { if (!clickBooth(e)) useHeld(); }
    else if (gameStore.getState().lookMode === 'drag') clickStart = { x: e.clientX, y: e.clientY, t: performance.now() };
  };
  const onCanvasUp = (e: MouseEvent): void => {
    if (e.button !== 0 || !clickStart) return;
    const quick = Math.hypot(e.clientX - clickStart.x, e.clientY - clickStart.y) < 6 && performance.now() - clickStart.t < 350;
    clickStart = null;
    if (quick && !clickBooth(e)) useHeld();
  };
  canvas.addEventListener('mousedown', onCanvasDown);
  canvas.addEventListener('mouseup', onCanvasUp);
  // Phones and tablets: the 用 button and a tap on the view stand in for the left click.
  // With a door, a stair or someone to talk to in front of you, 用 does that first (使用者 2027-01-02：先互動，不是先用手上的物品);
  // not while seated or riding, where there is always a prompt (to get up / off).
  const useTouch = (): void => {
    const st = gameStore.getState();
    if (st.interactPrompt && !st.sport && !seat && bikes.ridden < 0 && !storyStore.getState().live.race) api.interact();
    else useHeld();
  };
  const unbindTouchActions = bindTouchActions({ use: useTouch, tap: (x, y) => clickBooth({ clientX: x, clientY: y }) });

  actions.setLoadProgress(1);
  actions.setPhase('menu');

  if (import.meta.env.DEV) {
    installSurvey(campus, { teleport: (x, y, z) => teleport(x, y, z), look: (yaw) => rig.snap(readFocus(), yaw) });
    // Console handle for tuning and automated checks: __game.teleport(20, 0, 10), __game.state()
    Object.assign(window, {
      __game: {
        teleport,
        /** Rapier world and module (dev checks: floor heights by ray, overlaps). */
        physics,
        RAPIER,
        store: gameStore,
        model: model.source,
        world: env,
        textureBudget,
        campus,
        bakeOccluders: async (only?: string) => (await import('./tools/bakeOccluders')).bakeOccluders(renderer, scene, campus, teleport, only),
        scene,
        renderer,
        camera,
        library,
        interiors,
        playground,
        buildings: () => buildings(),
        courts,
        story,
        navigator,
        bikes,
        afterEffects,
        /** Point the camera along a world yaw (dev inspection). */
        look(yaw: number) {
          rig.snap(readFocus(), yaw);
        },
        root: model.root,
        state: () => ({
          x: Transform.x[eid], y: Transform.y[eid], z: Transform.z[eid],
          vy: Velocity.y[eid], grounded: CharacterMotor.grounded[eid] === 1,
          anim: ANIM_NAMES[AnimState.current[eid]!], cameraYaw: rig.yaw, fov: camera.fov,
        }),
      },
    });
  }

  const speedFx = createSpeedFx(document.getElementById('ui-root')!);
  const updateDebug = createDebugHud(debugEl, renderer);
  let clockSeconds = 0;
  let lastSave = 0;
  let lastJumpSeq = 0;
  let lastLandingSeq = 0;

  const onResize = (): void => {
    camera.aspect = viewWidth() / viewHeight();
    camera.updateProjectionMatrix();
    applySettings(gameStore.getState().settings); // DPR may change when moving between monitors
  };
  view.changed();
  onResize(); // the window may have changed size while the campus loaded

  const mouse = { dx: 0, dy: 0 };
  let accumulator = 0;
  let lastBoundaryWarning = -Infinity;
  /** Where you last stood on something (taken every half second): the way back if you fall off the map. */
  const stood = { at: -Infinity, x: 0, y: 0, z: 0 };
  let menuOrbit = 0.6;
  let lentBody: (() => void) | null = null;
  // While the exam runs, the streamed building interiors are unloaded (使用者：考試模式不要載入其他建築) and come back after.
  examRoom.hooks = {
    enter: () => {
      const far = 1e6;
      for (const b of handBuilt) b.update(far, 0, far);
      library.update(far, 0, far);
      interiors.update(far, 0, far);
      frameWork.finish(); // no frames of the campus run meanwhile
    },
    exit: () => {
      const f = readFocus();
      for (const b of handBuilt) b.update(f.x, f.y, f.z);
      library.update(f.x, f.y, f.z);
      interiors.update(f.x, f.y, f.z);
    },
    // Your own character sits at the exam desk (使用者：手和身體是角色自己的); it comes back afterwards.
    borrowBody: () => {
      hiddenForms.update(0, 0, true);
      const r = model.root;
      const head = r.getObjectByName('head');
      if (!joints || !head) return null;
      const home = { parent: r.parent, p: r.position.clone(), s: r.scale.clone(), v: r.visible };
      lentBody = () => {
        home.parent?.add(r);
        r.position.copy(home.p);
        // Upright again: renderSync only writes rotation.y. Restoring a quaternion turned more than 90° comes
        // back as Euler (π, π − y, π), and from then on the character walked mirrored.
        r.rotation.set(0, Transform.rotY[eid]!, 0);
        r.scale.copy(home.s);
        r.visible = home.v;
        for (const j of jointRest) { j.o.position.copy(j.p); j.o.quaternion.copy(j.q); j.o.scale.copy(j.s); }
      };
      return {
        root: r,
        head,
        pose: (clock, phone) => {
          applyPose(joints, computeSitPose(clock, ridePose));
          // Both hands come in and up to the phone held in the lap.
          joints.armL.rotation.x = joints.armR.rotation.x = -0.75 - 0.25 * phone;
          joints.armL.rotation.z = 0.22 - 0.12 * phone;
          joints.armR.rotation.z = -(0.22 - 0.12 * phone);
        },
      };
    },
    returnBody: () => { lentBody?.(); lentBody = null; },
  };
  const hiddenForms = createHiddenForms(model.root, playerResources, playerName, () => {
    const st = gameStore.getState();
    return st.phase === 'playing' && st.modal === 'none' && st.mapMode === 'mini'
      && !storyStore.getState().scene && !examRoom.active;
  });
  /** Time a frame may spend on building interiors and taking them down (one takes some 10–40 ms altogether). */
  const FRAME_WORK_MS = 2;
  /** The same in the menu for the campus navigation grid. */
  const NAV_PREPARE_MS = 5;
  let navReady = false;
  /** Shaders got ready behind the menu; what is left when you start is done as it comes into view. */
  const shaders = compileAhead(renderer, scene, camera);
  let shadersReady = false;
  let last = performance.now();
  let time = 0;
  let frame = 0;

  renderer.setAnimationLoop((now: number) => {
    if (view.changed()) onResize();
    // Never negative: a frame's timestamp can be older than `last` (slow first frame), and damping backwards blows up.
    const dt = Math.min(Math.max(0, now - last) / 1000, 0.1);
    if (gameStore.getState().phase === 'playing') autoResolution?.frame(now - last);
    last = now;
    time += dt;

    // Day 5 小考: a first-person scene of its own; the campus is neither updated nor drawn meanwhile.
    if (examRoom.active) {
      examRoom.frame(renderer, dt);
      return;
    }

    const ui = gameStore.getState();
    const playing = ui.phase === 'playing';
    if (!navReady && !playing) navReady = navigator.prepare(NAV_PREPARE_MS); // not on the first route
    else if (!shadersReady && !playing) shadersReady = shaders.next().done === true;

    input.consumeMouse(mouse);
    if (playing) {
      const k = ui.settings.mouseSensitivity;
      rig.rotate(mouse.dx * k, mouse.dy * k * (ui.settings.invertY ? -1 : 1));
      // Game clock: one real second = one game minute, frozen in menus.
      // …and stopped while a visual-novel scene is on screen.
      { const k = storyStore.getState().scene?.kind; if (k !== 'vn' && k !== 'leave') clockSeconds += dt * story.clockRate; }
      actions.setGameMinutes(START_MINUTES + Math.floor(clockSeconds));
    }

    // Fixed-step simulation: commands → controller → Rapier → pickups.
    accumulator += dt;
    let steps = 0;
    while (accumulator >= FIXED_DT && steps < MAX_SUBSTEPS) {
      drainCommands(handleCommand);
      const riding = bikes.ridden >= 0;
      moveMods.fly = ui.tester.fly && !riding;
      moveMods.noclip = ui.tester.noclip && !riding;
      if (seat && (input.held() & MOVE_BITS)) tryStandUp();
      // Not while a story scene (dialogue, mini-game) is on screen: you move again once it is closed.
      // 蹲下 (Ctrl held, or sneaking out of class): slow and low.
      crouching = !seat && !knock && bikes.ridden < 0 && !inWater && !sports.active && ((input.held() & Action.Crouch) !== 0 || story.forceCrouch);
      moveMods.speed = seat || knock || boarding || storyStore.getState().scene || playground?.frozen || sports.frozen || (ui.countdown && ui.countdown.text !== '開始！') ? 0 : ui.tester.speed * story.speedFactor * sports.speedFactor * (bikes.riddenKind === 'formula' ? 2.1 : bikes.riddenKind === 'scooter' ? SCOOTER_SPEED_FACTOR : 1) * (inWater ? 0.55 : 1) * (crouching ? 0.4 : 1);
      // In a queue you keep your place: a stroll up as it moves, then face the counter.
      const lead = seat || knock || riding ? null : story.queueLead(Transform.x[eid]!, Transform.z[eid]!);
      moveMods.drive = lead;
      if (lead && moveMods.speed > 0) moveMods.speed = 0.6;
      moveMods.noJump = sports.active || !!knock || crouching || !!lead || inCameraMode; // Space is the shutter there
      moveMods.bike = riding;
      moveMods.reverse = riding;
      moveMods.body = riding ? bikes.bodyOf(bikes.ridden, backHeld()) : null;
      moveMods.blocked = riding ? insideBuilding : null;
      moveMods.wet = riding ? wetAt : null;
      moveMods.wetReach = riding ? wetReach(bikes.riddenKind, backHeld()) : 0;
      controller.update(world, FIXED_DT, input.consumePressed(), inCameraMode ? phoneCam.facing + Math.PI : rig.yaw, groundFilter, moveMods);
      // Backing up on the wheel: the view goes round with the vehicle, so W then drives off the way it now points.
      if (moveMods.reverse && backHeld()) rig.turn(Transform.rotY[eid]! - Transform.prevRotY[eid]!);
      physics.step();
      if (seat) teleport(seat.x, seat.y, seat.z, seat.facing); // held in place while seated
      if (lead && !lead.x && !lead.z) Transform.rotY[eid] = dampAngle(Transform.rotY[eid]!, lead.yaw, 8, FIXED_DT);
      if (knock) {
        // Thrown: slide along the ground, slowing, stopped by walls; then get up.
        knock.t += FIXED_DT;
        const step = knock.speed * FIXED_DT;
        if (step > 0.001) {
          const free = clearAhead(knock.dx, knock.dz, step + 0.45);
          if (free > step + 0.4) shiftPlayer(knock.dx * step, knock.dz * step);
          else knock.speed = 0;
        }
        knock.speed *= Math.exp(-3.2 * FIXED_DT);
        Transform.rotY[eid] = Transform.prevRotY[eid] = knock.facing;
        if (knock.t >= knock.total) knock = null;
      } else if (playing && !seat && !ui.tester.noclip && !ui.tester.fly && Math.abs(Transform.y[eid]! - moundAt(Transform.x[eid]!, Transform.z[eid]!)) < 1.5) {
        // People and vehicles are solid; a moving vehicle (or running into one fast) knocks you down.
        // Only at street level: not from upstairs (or the underground dorm rooms) above / below where they walk.
        const c = traffic.collide(Transform.x[eid]!, Transform.z[eid]!, bikes.ridden >= 0 ? 0.55 : 0.32, Velocity.x[eid]!, Velocity.z[eid]!);
        if (c.push) shiftPlayer(c.push[0], c.push[1]);
        if (c.knock) knockDown(c.knock);
      }
      // Safety net: anything that drops the player out of the world (a missed collider) respawns them.
      // First back to where you last stood, as soon as there is nothing at all below you.
      if (playing && !seat && !ui.tester.noclip && !ui.tester.fly) {
        const x = Transform.x[eid]!, y = Transform.y[eid]!, z = Transform.z[eid]!;
        if (CharacterMotor.grounded[eid] === 1) {
          if (time - stood.at > 0.5) { stood.at = time; stood.x = x; stood.y = y; stood.z = z; }
        } else if (stood.at > -1 && y < stood.y - 4 && y < -4 && y > -40
          && !physics.castRay(new RAPIER.Ray({ x, y, z }, { x: 0, y: -1, z: 0 }), 60, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, colliders[eid], undefined, groundFilter)) {
          if (bikes.ridden >= 0) bikes.dismount();
          teleport(stood.x, stood.y, stood.z, Transform.rotY[eid]!);
        }
      }
      if (playing && Transform.y[eid]! < -40) {
        handleCommand({ type: 'respawn' });
        actions.toast('已回到重生點');
      }
      // Walking into the invisible campus boundary: say why, at most every few seconds.
      if (playing && time - lastBoundaryWarning > 4 && env.distanceToBoundary(Transform.x[eid]!, Transform.z[eid]!) < 0.8) { // up against it (a route may pass a metre away)
        lastBoundaryWarning = time;
        actions.toast('🚧 校外區域禁止進入');
      }
      const gained = coins.collect(world, Transform.x[eid]!, Transform.y[eid]!, Transform.z[eid]!, time);
      if (gained > 0) {
        actions.addCoins(gained);
        audio.play('coin');
      }
      accumulator -= FIXED_DT;
      steps++;
    }
    if (steps === MAX_SUBSTEPS) accumulator = 0;

    if (playing && !streamAt && !ui.fading) updateArea(time, Transform.x[eid]!, Transform.y[eid]!, Transform.z[eid]!);
    if (playing && !streamAt && !ui.fading) updateNav(time, Transform.x[eid]!, Transform.z[eid]!);
    workOnRoute();
    navLine.setHidden(awakeView.on);
    navLine.update(dt, time);
    const doorMoved = autoDoors.update(dt, Transform.x[eid]!, Transform.y[eid]!, Transform.z[eid]!);
    if (doorMoved && playing) audio.foley?.door(doorMoved.kind, doorMoved.opening, doorMoved.opening ? 0.9 : 0.6);
    const gateMoved = dormYard.update(dt, Transform.x[eid]!, Transform.y[eid]!, Transform.z[eid]!, story.confined, story.refuseLeave);
    if (gateMoved && playing) audio.foley?.door('gate', gateMoved === 'open', gateMoved === 'open' ? 0.9 : 0.6);
    if (playing && !ui.fading && !story.confined && inLobbyCurtain(Transform.x[eid]!, Transform.y[eid]!, Transform.z[eid]!)) dormUnitTravel(true);
    const gateEvent = sensorGates.update(dt, time, Transform.x[eid]!, Transform.z[eid]!, ui.inventory.some((s) => s?.id === 'studentCard'));
    const staffEvent = staffGates.update(dt, time, Transform.x[eid]!, Transform.z[eid]!, traffic.leaving);
    const hasLicense = ui.inventory.some((s) => s?.id === 'teacherCard');
    staffGuard.update(dt, time, Transform.x[eid]!, Transform.z[eid]!, hasLicense);
    if (playing && staffEvent === 'opened') audio.foley?.door('gate', true, 0.9);
    else if (playing && staffEvent === 'blocked') actions.toast('🚫 學人宿舍出口，只出不進');
    else if (playing && staffEvent === 'entered') storyEvents.professor();
    else if (playing && staffEvent === 'turnedAway') {
      if (hasLicense) actions.toast(bikes.ridden >= 0 ? '🪪 先下車，把教師執照拿給警衛看' : '🪪 把教師執照拿給警衛看，他就會開門');
      else if (!turnedAway && ui.modal === 'none' && !ui.fading && !sports.active && !story.racing && !storyStore.getState().scene) { turnedAway = true; talkToGuard(); }
      else actions.toast('🚫 警衛：滾出去！');
    }
    turnedAway &&= Math.hypot(Transform.x[eid]! - staffGuard.x, Transform.z[eid]! - staffGuard.z) < 14; // said once each time you come
    if (playing && gateEvent === 'opened' && !story.racing) { actions.toast('嗶！學生證感應成功'); audio.play('click'); }
    else if (playing && gateEvent === 'noCard') actions.toast('🚫 需要學生證感應才能通過');
    if (!playing) lastSave = time;
    else if (time - lastSave > AUTOSAVE_SECONDS) {
      lastSave = time;
      saveNow();
    }

    // Variable-rate presentation.
    renderSyncSystem(world, accumulator / FIXED_DT);
    if (boarding && (boarding.t >= boarding.time || bikes.ridden !== boarding.index)) boarding = null;
    /** The ridden bike's saddle as drawn, when it is not simply under the rider. */
    let saddle: MountPose | null = null, seated = 1;
    if (boarding && objects[eid]) {
      const o = objects[eid]!, { from, bike } = boarding;
      boarding.t += dt;
      const u = Math.min(1, boarding.t / boarding.time), k = u * u * (3 - 2 * u);
      saddle = { x: mix(bike.x, o.position.x, k), y: mix(bike.y, o.position.y, k), z: mix(bike.z, o.position.z, k), yaw: lerpAngle(bike.yaw, o.rotation.y, k) };
      o.position.set(mix(from.x, o.position.x, k), mix(from.y, o.position.y, k), mix(from.z, o.position.z, k));
      o.rotation.y = lerpAngle(from.yaw, o.rotation.y, k);
      seated = k;
    }
    restJoints();
    animationSystem(world, dt, time);
    if (knock && joints) {
      applyPose(joints, computeFallPose(knock.t, knock.total, ridePose));
    } else if (seat && joints) {
      applyPose(joints, seat.s.kind === 'bed' ? computeLiePose(time, ridePose) : computeSitPose(time, ridePose, storyStore.getState().handUp));
    } else if (crouching && joints) {
      const speed = Math.hypot(Velocity.x[eid]!, Velocity.z[eid]!);
      crouchGait += dt * speed * 4.5;
      applyPose(joints, computeCrouchPose(crouchGait, time * CLOCK_RATE, speed > 0.2, ridePose));
    } else if (bikes.ridden >= 0 && objects[eid]) {
      const o = objects[eid]!;
      const on = saddle ?? { x: o.position.x, y: o.position.y, z: o.position.z, yaw: o.rotation.y };
      const along = rollSpeed();
      bikes.update(dt, on.x, on.y, on.z, on.yaw, along < 0 ? along : Math.hypot(Velocity.x[eid]!, Velocity.z[eid]!));
      const powered = bikes.riddenKind !== 'bike';
      bikes.setTail(powered && along < -0.2 ? 'reverse' : powered && backHeld() && along > 0.3 ? 'brake' : 'off');
      lookBack = damp(lookBack, backHeld() && along < 0.3 ? 1 : 0, 7, dt);
      // After the animation driver, so the seated pose wins over the locomotion clips.
      if (joints) {
        computeRidePose(bikes.pedal, time * CLOCK_RATE, ridePose);
        if (bikes.riddenKind === 'formula') {
          ridePose.bob = .11 + .32 * (FORMULA_SCALE - 1);
          ridePose.legL = ridePose.legR = -1.37;
          ridePose.lean = .06;
        }
        if (seated < 1) for (const key of POSE_KEYS) ridePose[key] = mix(standingPose[key], ridePose[key], seated);
        applyPose(joints, ridePose);
        joints.head.rotation.y = lookBack * 1.9; // over the shoulder while backing up
      }
    } else if (joints && objects[eid] && inWater) {
      // Deep enough to swim: crawl when moving, tread water when still (hips at the water line).
      const footY = Transform.y[eid]!;
      const depth = waterLevel(pondAt(Transform.x[eid]!,Transform.z[eid]!),lakeBank,Transform.x[eid]!,Transform.z[eid]!) - footY;
      if (depth > 0.3) {
        const speed = Math.hypot(Velocity.x[eid]!, Velocity.z[eid]!);
        const moving = speed > 0.4;
        swimStroke += dt * (moving ? 2.2 + speed * 0.6 : 1);
        const float = Math.max(0, depth - BODY_REST_Y - (moving ? 0.12 : 0.42));
        applyPose(joints, computeSwimPose(swimStroke, time * CLOCK_RATE, moving, float, ridePose));
        // A wake: small splash rings every so often while swimming.
        if (moving && time - lastWake > 0.55) {
          lastWake = time;
          ponds.splash(Transform.x[eid]!, Transform.z[eid]!);
        }
      }
    }
    if (punchT >= 0) {
      punchT += dt;
      if (punchT >= PUNCH_TIME || knock || seat) punchT = -1;
      else if (joints) addPunch(joints, punchT / PUNCH_TIME);
    }
    footsteps(bikes.ridden >= 0);
    coins.render(world, time);
    if (story.racing !== raceMode) {
      raceMode = story.racing;
      applyAmbient(gameStore.getState().ambient);
      if (raceMode && bikes.ridden >= 0) { bikes.dismount(); actions.toast('🚫 路跑進行中，禁止騎乘任何車輛！'); }
    }
    traffic.update(dt, Transform.x[eid]!, Transform.z[eid]!);
    ponds.update(dt, time);
    hand.rotation.z = Math.sin(time * 3) * .23;
    hand.rotation.y = Math.atan2(Transform.x[eid]! - hx, Transform.z[eid]! - hz);
    {
      // In the water: slow wading; a splash (and the story hears of it) on the way in.
      const px = Transform.x[eid]!, pz = Transform.z[eid]!;
      const pond = pondAt(px, pz);
      const wet = !!pond && Transform.y[eid]! < waterLevel(pond,lakeBank,px,pz) + 0.15;
      if (wet && !inWater && pond) {
        ponds.splash(px, pz);
        audio.play('close');
        storyEvents.lake(pond.name);
      }
      inWater = wet;
    }
    {
      const night = env.setTimeOfDay(ui.gameMinutes % 1440);
      if (night !== lastNight) {
        lastNight = night;
        streetscape.setNight(night);
        traffic.setNight(night);
      }
    }
    {
      const riding = bikes.ridden >= 0;
      const px = Transform.x[eid]!, pz = Transform.z[eid]!;
      if (riding && playing) {
        const moved = Math.hypot(px - storyFrame.x, pz - storyFrame.z);
        if (moved < 5) storyEvents.bikeMoved(moved);
        if (Math.hypot(Velocity.x[eid]!, Velocity.z[eid]!) > 2.5 && traffic.hit(px, pz, 0.9)) {
          storyEvents.bikeHit();
          audio.play('thud', 0.7);
          audio.play('hit');
        }
      }
      if (!riding) lookBack = 0;
      storyFrame.x = px;
      storyFrame.y = Transform.y[eid]!;
      storyFrame.z = pz;
      storyFrame.y = Transform.y[eid]!;
      storyFrame.area = areaAt(px, Transform.y[eid]!, pz)?.title ?? null;
      storyFrame.minutes = ui.gameMinutes;
      storyFrame.riding = riding;
      storyFrame.sprinting = focus.sprinting;
      storyFrame.playing = playing && !streamAt && ui.modal !== 'story'; // (not from where you wait for a save to load)
      storyFrame.viewYaw = rig.yaw;
      storyFrame.seatedIn = seat && seat.s.kind === 'chair' ? seat.s.building : null;
      storyFrame.seatedRoom = seat && seat.s.kind === 'chair' ? seat.s.room : null;
      storyFrame.bed = seat && seat.s.kind === 'bed' ? { building: seat.s.building, room: seat.s.room ?? '' } : null;
      storyFrame.lying = !!seat && seat.s.kind === 'bed';
      storyFrame.jumps = CharacterMotor.jumpSeq[eid]!;
      storyFrame.modal = ui.modal;
      story.update(dt, storyFrame);
      // On-screen pointer: the navigation goal, else the main objective.
      const sst = storyStore.getState();
      const mainPin = sst.pins.find((p) => p.key === 'main');
      const nav = ui.nav, n = nav?.leg.length ?? 0;
      // Toward the stairs / lift / door first when the goal is on another floor.
      const aim = nav && navRoads && story.raceLeg(nav.x, nav.z) ? story.raceAim(px, pz) : null; // 路跑: along the course
      const target = nav && aim ? { x: aim.x, z: aim.z, dist: aim.left, name: nav.name, color: '#2f6fd0', icon: '🏁' } : nav ? (nav.via && n >= 3
        ? { x: nav.leg[n - 3]!, y: nav.leg[n - 2]!, z: nav.leg[n - 1]!, name: `${nav.via}（${nav.name}）`, color: '#2f6fd0', icon: '🏁' }
        : { x: nav.x, y: nav.y ?? 0, z: nav.z, name: nav.name, color: '#2f6fd0', icon: '🏁' })
        : mainPin && sst.enabled ? { x: mainPin.x, z: mainPin.z, name: sst.live.place ?? '主線目標', color: '#f08a24', icon: mainPin.icon } : null;
      navPointer.update(camera, target, px, pz, playing && ui.modal === 'none' && ui.mapMode === 'mini');
    }
    // A broom / mop selected on the hotbar is carried in the right hand.
    {
      const sel = ui.inventory[ui.hotbarIndex]?.id;
      const want = (sel === 'broom' || sel === 'mop') && ui.modal !== 'inspect' ? sel : null;
      if (handTool && handTool.id !== want) { handTool.g.removeFromParent(); handTool = null; }
      if (want && !handTool) {
        const arm = model.root.getObjectByName('armR');
        if (arm) {
          const g = new Group();
          const m = toolProps.makeModel(want);
          m.position.y = -0.8; // grip it a little above the middle of the stick
          g.add(m);
          g.scale.setScalar(1.6); // the arm joint is scaled down with the mascot
          g.position.set(0, -0.3, 0.06);
          arm.add(g);
          handTool = { id: want, g };
        }
      }
    }
    // Held item (inspect view): in front of the camera, turned by the mouse; a small copy in the hand.
    {
      const insp = playing && ui.modal === 'inspect' ? ui.inspect : null;
      if (!insp || (held && held.id !== insp.id)) dropHeld();
      if (insp && !held) {
        const extra = { name: playerName(), id: studentId(storyStore.getState().progress.studentNo) };
        held = { id: insp.id, view: createItemModel(insp.id, extra), hand: createItemModel(insp.id, extra) };
        held.view.group.renderOrder = 10;
        scene.add(held.view.group);
        const hand = model.root.getObjectByName('armR');
        held.hand.group.scale.setScalar(0.14);
        held.hand.group.position.set(0, -0.34, 0.05);
        hand?.add(held.hand.group);
        heldTurn.yaw = inspectView.yaw; heldTurn.pitch = inspectView.pitch; heldTurn.zoom = inspectView.zoom;
      }
      if (held) {
        const k = Math.min(1, dt * 10);
        heldTurn.yaw += (inspectView.yaw - heldTurn.yaw) * k;
        heldTurn.pitch += (inspectView.pitch - heldTurn.pitch) * k;
        heldTurn.zoom += (inspectView.zoom - heldTurn.zoom) * k;
        camera.getWorldDirection(viewDir);
        const g = held.view.group;
        g.position.copy(camera.position).addScaledVector(viewDir, 0.62 / heldTurn.zoom);
        g.position.y -= 0.03;
        heldEuler.set(heldTurn.pitch, heldTurn.yaw, 0);
        g.quaternion.copy(camera.quaternion).multiply(heldQ.setFromEuler(heldEuler));
        g.scale.setScalar(0.26);
        if (joints) joints.armR.rotation.x = -1.3; // holding it up
      }
    }
    const f = readFocus();
    hiddenForms.update(playing ? dt : 0, Math.hypot(Velocity.x[eid]!, Velocity.z[eid]!),
      !!seat || !!knock || inWater || crouching || bikes.ridden >= 0 || wardrobeFront !== null || !!ui.sport,
      ui.phase === 'menu');
    rig.setFirstPerson(playing && sports.firstPerson);
    rig.rush = playing ? story.rush : 0;
    speedFx.frame(dt, rig.rush);
    rig.update(dt, f, colliders[eid], cameraFilter);
    // In a tight spot the camera sits right behind the character: hide it rather than fill the view.
    // Seated in a small room: keep it on screen. Lying in a loft bed the arm is cramped under the ceiling and
    // would sit inside the body (使用者：躺上床破圖), so it hides like when standing against a wall.
    model.root.visible = wardrobeFront !== null || !rig.firstPerson && (rig.distance > CAMERA.hideCharacterBelow || (!!seat && seat.s.kind !== 'bed'));
    // Phone camera: first person, the character turns with the view; hidden from the main camera.
    if (ui.phase === 'playing' && ui.modal === 'camera' && objects[eid]) {
      if (!inCameraMode) {
        inCameraMode = true;
        phoneCam.enter(Transform.rotY[eid]!);
      }
      Transform.rotY[eid] = Transform.prevRotY[eid] = phoneCam.facing;
      objects[eid]!.rotation.y = phoneCam.facing;
      phoneCam.frame(feet.copy(objects[eid]!.position), model.root, ui.cameraSelfie, ui.cameraZoom);
    } else if (inCameraMode) {
      inCameraMode = false;
      phoneCam.exit();
      rig.snap(readFocus(), Transform.rotY[eid]! + Math.PI);
    }
    // 上課撐住別睡：the lesson from your own eyes.
    if (awakeView.on && seat && seat.s.kind === 'chair') {
      awakeCam.frame(dt, seat.x, seat.s.base, seat.z, seat.s.yaw);
      model.root.visible = false;
    } else awakeCam.exit();
    if (ui.phase === 'menu') {
      // Title screen: a slow aerial orbit around the dorms behind the menu panel.
      menuOrbit += dt * MENU_ORBIT_RATE;
      camera.position.set(spawn.x + Math.cos(menuOrbit) * MENU_ORBIT_RADIUS, MENU_ORBIT_HEIGHT, spawn.z + Math.sin(menuOrbit) * MENU_ORBIT_RADIUS);
      camera.lookAt(spawn.x, 8, spawn.z);
    }
    env.followShadow(f.x, f.z);
    const near = streamAt ?? f;
    env.update(near.x, near.z);
    // Hand-built interiors stream around `near` too: a save on an upper storey (MA214, 圖書館 2F …) only
    // gets a floor once its building's interior is loaded, and during a load the player is still standing
    // at the start point. Streaming around the player there left the floor missing, so the load timed out
    // (10 s of black) and dropped you back at the respawn point.
    const keepLoaded = streamAt ? f : null; // don't unload the floor the player is standing on meanwhile
    // 路跑 on a phone: the course is fenced off, so no building you run past needs its rooms. They came and went all the way
    // round, 60 MB and more of pictures each, until the phone loaded the page again (使用者 2026-12-30：路跑跑到一半重新整理).
    const outside = LIGHT_VIEW && playing && !streamAt && !!storyStore.getState().live.race;
    const nx = outside ? 1e6 : near.x, nz = outside ? 1e6 : near.z;
    library.update(nx, near.y, nz, keepLoaded);
    for (const b of handBuilt) b.update(nx, near.y, nz, keepLoaded);
    interiors.update(nx, near.y, nz, keepLoaded);
    frameWork.run(FRAME_WORK_MS);
    const earned = playing ? (playground?.update(dt, time, f.x, f.z) ?? 0) + sports.update(dt, time, f.x, f.y, f.z, rig.yaw, rig.pitch) : 0;
    if (earned > 0) {
      actions.addCoins(earned);
      audio.play('coin');
    }
    const vehiclePrompt = () => {
      if (raceMode) return null;
      const i = bikes.nearest(f.x,f.y,f.z);
      if (i < 0) return null;
      const kind = bikes.kindOf(i);
      return kind === 'formula' ? '按 E 啟動方程式賽車' : kind === 'scooter' ? '按 E 騎機車' : '按 E 騎腳踏車';
    };
    const secret = nearbySecret(), guarded = staffGuard.near(f.x, f.y, f.z);
    actions.setInteractPrompt(
      !playing || playground?.racing ? null
        : knock ? null
        : bikes.ridden >= 0 ? (bikes.riddenKind === 'scooter' ? '按 E 停車下來' : bikes.parkSlot() >= 0 ? '按 E 停車' : '按 E 下車')
          : seat ? story.seatLock() !== null ? null : (seat.s.kind === 'bed' ? '按 E 或移動鍵下床' : '按 E 或移動鍵起身')
          : secret === 'cube' ? '按 E 拿取咖啡色方塊'
          : secret === 'hand' ? '按 E 與學長對話'
          : guarded === 'card' ? '按 E 撿起教師執照'
          : guarded === 'guard' ? (hasLicense ? '按 E 出示教師執照' : '按 E 和警衛說話')
          : nearFormulaKey() ? '按 E 拿取車鑰匙'
          : nearestTarget()?.prompt
            ?? (sports.active ? null : story.prompt(storyFrame))
            ?? (sports.prompt(f.x, f.y, f.z))
            ?? (sports.active ? null : (() => { const st = nearestSeat(); return st ? (st.kind === 'bed' ? '按 E 躺上床' : '按 E 坐下') : null; })())
            ?? (f.y < 1.5 && traffic.cyclistNear(f.x, f.z, ROB_REACH) ? '按 E 搶走他的腳踏車' : null)
            ?? (playground?.canStart(f.x, f.z) ? '按 E 開始跑道計時賽' : vehiclePrompt()),
    );

    telemetry.x = f.x;
    telemetry.z = f.z;
    telemetry.facing = Transform.rotY[eid]!;
    telemetry.cameraYaw = rig.yaw;
    camera.getWorldDirection(svDir);
    updateStreetView(f.x, f.z, (Math.atan2(svDir.x, -svDir.z) * 180) / Math.PI, (Math.asin(Math.max(-1, Math.min(1, svDir.y))) * 180) / Math.PI);
    if (CharacterMotor.jumpSeq[eid] !== lastJumpSeq) {
      lastJumpSeq = CharacterMotor.jumpSeq[eid]!;
      audio.play('jump', 0.7);
    }
    if (CharacterMotor.landingSeq[eid] !== lastLandingSeq) {
      lastLandingSeq = CharacterMotor.landingSeq[eid]!;
      const impact = CharacterMotor.landingSpeed[eid]!;
      if (impact > 3) audio.play('land', Math.min(1, impact / 12));
    }
    // 衣櫃: the camera stays straight in front of you (使用者：不可旋轉人物); the view is shifted right so you
    // stand on the left (`setViewOffset`), and put back when the wardrobe closes.
    if (wardrobeFront !== null) {
      rig.aim(wardrobeFront);
      const w = viewWidth(), h = viewHeight();
      // Zoomed by cropping (below 1 = wider, when a wall pushes the camera up to you), so you fill the same part of the screen however close the walls keep the camera.
      // An upright phone or tablet has the clothes along the bottom: you stand above them instead.
      const upright = LIGHT_VIEW && h > w;
      const midX = upright ? 0.5 : 0.29, midY = upright ? 0.27 : 0.52, tall = upright ? 0.38 : 0.66;
      if (camera.view?.enabled) camera.clearViewOffset();
      camera.updateMatrixWorld();
      const top = wardrobeTop.set(f.x, f.y + WARDROBE_TALL, f.z).project(camera), topX = top.x, topY = top.y;
      const feet = wardrobeTop.set(f.x, f.y, f.z).project(camera);
      const zoom = Math.max(0.4, (tall * 2) / Math.max(0.1, topY - feet.y));
      const cx = ((topX + feet.x) / 4 + 0.5) * w, cy = (0.5 - (topY + feet.y) / 4) * h;
      camera.setViewOffset(w, h, cx - (midX * w) / zoom, cy - (midY * h) / zoom, w / zoom, h / zoom);
    } else if (camera.view?.enabled) camera.clearViewOffset();
    afterEffects.update(dt, playing);
    if (frame++ % 6 === 0) { hideTooSmall(camera); hideFarInstances(camera); }
    bikes.showNear(camera.position.x, camera.position.z);
    leaveOutUnseen(scene, camera, ui.settings.shadows !== 'off');
    // Behind the blurred phone or the pause menu a phone draws every third frame: nobody sees the difference.
    const covered = LIGHT_VIEW && (ui.modal === 'phone' || ui.phase === 'paused') && frame % 3 !== 0;
    if (!clubCover.on && !covered) renderer.render(scene, camera); // a club game's stage covers all of it
    stripColour?.tick(performance.now());
    canvasSaver?.tick(performance.now());
    textureBudget?.tick(performance.now());

    if (ui.settings.showDebug) updateDebug(dt, {
      x: f.x, y: f.y, z: f.z,
      speed: Math.hypot(Velocity.x[eid]!, Velocity.z[eid]!),
      grounded: CharacterMotor.grounded[eid] === 1,
      anim: ANIM_NAMES[AnimState.current[eid]!] ?? '?',
      ...env.stats(),
    });
  });

  // Full teardown path, exercised by Vite HMR so leaks show up during development.
  import.meta.hot?.dispose(() => {
    renderer.setAnimationLoop(null);
    view.dispose();
    window.removeEventListener('pagehide', saveIfPlaying, true);
    document.removeEventListener('visibilitychange', onVisibility, true);
    window.removeEventListener('blur', saveIfPlaying);
    window.removeEventListener('beforeunload', onBeforeUnload);
    canvas.removeEventListener('click', onCanvasClick);
    unbindTouchActions();
    canvas.removeEventListener('mousedown', onCanvasDown);
    canvas.removeEventListener('mouseup', onCanvasUp);
    unsubscribe();
    stopCubeSync();
    hiddenForms.dispose();
    removeHotkeys();
    uiRoot.unmount();
    lock.dispose();
    fullscreen.dispose();
    for (const stop of stopMusicSync) stop();
    audio.dispose();
    input.dispose();
    coins.dispose(world);
    library.dispose();
    for (const b of handBuilt) b.dispose();
    skyBridge?.dispose();
    autoDoors.dispose();
    mgmtFeatures.dispose();
    mgmtSteps.dispose();
    mgmtEntrance.dispose();
    maSheds?.dispose();
    mbSheds.dispose();
    raisedWalks.dispose();
    shedTrees.dispose();
    yuntayExterior.dispose();
    mdExterior.dispose();
    dormFeatures.dispose();
    dormCFacade.dispose();
    dormDFacade.dispose();
    dormBFacade.dispose();
    unitDecor?.dispose();
    dormCourtyard.dispose();
    dormYard.dispose();
    dormPaving.dispose();
    roadDrains.dispose();
    dormCPlants.dispose();
    dormLawnPath.dispose();
    grassParking.dispose();
    dormCJunction.dispose();
    humanitiesCorner.dispose();
    adminQuad.dispose();
    humanitiesQuarter.dispose();
    designQuarter.dispose();
    dormGLot.dispose();
    futureQuarter.dispose();
    rinkQuarter.dispose();
    baseballField.dispose();
    researchQuarter.dispose();
    engineeringQuarter.dispose();
    yunxuQuarter.dispose();
    cafeteriaQuarter.dispose();
    staffQuarter.dispose();
    eastLot.dispose();
    mound.dispose();
    libraryQuarter.dispose();
    designRoad.dispose();
    activityWalks.dispose();
    longtanJunction.dispose();
    mgmtCorner.dispose();
    constructionFence.dispose();
    hilife?.dispose();
    ponds.dispose();
    mgmtCourtyard?.dispose();
    maOffice?.dispose();
    mbLobby?.dispose();
    mbForecourt?.dispose();
    interiors.dispose();
    frameWork.finish();
    bikes.dispose();
    afterEffects.dispose();
    traffic.dispose();
    story.dispose();
    unsubOutfit();
    dropHeld();
    outfitter.dispose();
    navPointer.dispose();
    sportFinished.delete(onSport);
    trackFinished.delete(onTrack);
    playground?.dispose();
    sports.dispose();
    courts.dispose();
    mainGate?.dispose();
    guanyun?.dispose();
    reviewStand?.dispose();
    sportsArea.dispose();
    dormG.dispose();
    navLine.dispose();
    scooterLots.dispose();
    longtanSidewalks.dispose();
    streetscape.dispose();
    blockWalls.dispose();
    staffGates.dispose();
    staffGuard.dispose();
    sensorGates.dispose();
    env.dispose();
    player.despawn();
    controller.dispose();
    sceneResources.dispose();
    physics.free();
    renderer.dispose();
  });
}

if (import.meta.env.PROD) blockDevtoolsKeys(); // the deployed game only: `npm run dev` keeps them
boot().catch((err: unknown) => {
  console.error(err);
  document.body.insertAdjacentHTML('beforeend', `<pre style="position:fixed;bottom:8px;left:8px;color:#b00">${String(err)}</pre>`);
});

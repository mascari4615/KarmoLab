// 레벨에 맞는 마을. 큰 배경과 순위 줄 오른쪽 끝의 그림 (넥슨 것이라 저장소에 없음, /img/scene/town-<이름>. 없으면 하늘과 땅 색)
// 이름을 더하면 서버의 허용 목록 (src/routes/img.ts IMG_SCENES) 에도 더함. 시험이 둘을 견줌
export const TOWNS = [[285, 'carcion'], [280, 'arteria'], [275, 'dowon'], [270, 'odium'], [265, 'arcs'], [260, 'cern'], [255, 'limen'], [245, 'moonbridge'], [235, 'esfera'], [230, 'morass'], [225, 'arcana'], [220, 'lache'], [210, 'chuchu'], [200, 'yeoro'], [100, 'leafre'], [0, 'hene']];
export const townOf = (lv) => `/img/scene/town-${TOWNS.find(([from]) => (lv ?? 0) >= from)[1]}`;

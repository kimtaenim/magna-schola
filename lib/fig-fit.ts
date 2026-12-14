/**
 * 그림 자리 맞추기 — 그림을 제 비율 그대로 그림 칸(.bp-fig)에 맞춘다.
 *
 * CSS 의 flex 줄임에 맡기면 브라우저(특히 아이폰 사파리)에 따라 높이만 줄고 폭은 그대로여서
 * 가로세로 비율이 깨진다. 그래서 칸의 크기를 재고, 폭은 칸 폭의 % 로, 높이는 aspect-ratio 로 정한다.
 * 비율만 다루므로 화면 확대(zoom)와 상관없이 맞고, 인쇄에도 그대로 간다.
 *
 * 쪽 화면(React)과 내려받는 HTML(그 안의 작은 스크립트)이 같은 계산을 쓴다.
 */
export function figSize(
  fig: { width: number; height: number },
  capBlock: number,
  natural: { width: number; height: number },
  scalePct: number,
): { widthPct: number } | null {
  if (!natural.width || !natural.height || fig.width <= 0 || fig.height <= 0) return null
  const s = Math.min(100, Math.max(5, scalePct)) / 100
  const ratio = natural.width / natural.height
  const availW = fig.width * s
  const availH = Math.max(1, (fig.height - capBlock) * s)
  const w = Math.min(availW, availH * ratio)
  return { widthPct: (w / fig.width) * 100 }
}

/** 내려받는 HTML 에 넣는 같은 계산 (스크립트 글) */
export const FIG_FIT_SCRIPT = `(function(){
function fit(img){var fig=img.parentElement;if(!fig||!img.naturalWidth)return;
var fr=fig.getBoundingClientRect();if(!fr.width||!fr.height)return;
var cap=img.nextElementSibling,cb=0;if(cap){var ir=img.getBoundingClientRect();cb=cap.getBoundingClientRect().bottom-ir.bottom;}
var s=Math.min(100,Math.max(5,Number(img.dataset.scale)||100))/100,r=img.naturalWidth/img.naturalHeight;
var w=Math.min(fr.width*s,Math.max(1,(fr.height-cb)*s)*r);
img.style.maxWidth='none';img.style.maxHeight='none';img.style.flex='none';img.style.height='auto';
img.style.aspectRatio=img.naturalWidth+' / '+img.naturalHeight;img.style.width=(w/fr.width*100)+'%';}
function all(){document.querySelectorAll('.fig img').forEach(function(i){if(i.complete)fit(i);else i.addEventListener('load',function(){fit(i)});});}
if(document.readyState!=='loading')all();else document.addEventListener('DOMContentLoaded',all);
window.addEventListener('beforeprint',all);window.addEventListener('resize',all);
})();`

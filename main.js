// ==UserScript==
// @name         YouTube 智慧浮動縮小視窗
// @namespace    http://tampermonkey.net/
// @version      7.45
// @description  滾動頁面時自動將影片變為右下角浮動視窗。支援 Firefox Canvas 鏡像渲染、智慧時間戳記、紫色漸層進度條、放大 1.25 倍圓潤粗體「回到頂端」圖示與完整 Tooltip 邏輯。
// @author       sta16ust
// @match        https://www.youtube.com/watch*
// @grant        none
// @run-at       document-end
// ==/UserScript==

(function() {
    'use strict';

    let floatingContainer = null;
    let canvas = null;
    let ctx = null;
    let animId = null;
    let isFloating = false;
    let placeholder = null;
    let captionsContainer = null;

    let progressBar = null;
    let progressFilled = null;
    let timeDisplay = null;
    let isDragging = false;

    let subBtn = null;
    let subTooltip = null;
    let loopBtn = null;
    let loopTooltip = null;

    let scrollTopBtn = null;
    let scrollTopTooltip = null;

    let autoPlayBtn = null;
    let autoPlayTooltip = null;

    let speedControlContainer = null;
    let speedDownBtn = null;
    let speedDownTooltip = null;
    let speedTextDisplay = null;
    let speedTextTooltip = null;
    let speedUpBtn = null;
    let speedUpTooltip = null;

    let lastActionTime = 0; // 紀錄最近一次快進/倒回的時間戳記

    const TARGET_HEIGHT = 360; // 高度固定 360px
    let currentWidth = 640;    // 依比例動態計算寬度

    // 時間格式化工具函式
    function formatTime(seconds) {
        if (isNaN(seconds) || seconds < 0) seconds = 0;
        const h = Math.floor(seconds / 3600);
        const m = Math.floor((seconds % 3600) / 60);
        const s = Math.floor(seconds % 60);

        const pad = (num) => String(num).padStart(2, '0');

        if (h > 0) {
            return `${pad(h)}:${pad(m)}:${pad(s)}`;
        } else {
            return `${pad(m)}:${pad(s)}`;
        }
    }

    // 終極精準直播判定
    function isYouTubeLive() {
        const player = document.querySelector('#movie_player');

        try {
            if (player && typeof player.getVideoData === 'function') {
                const data = player.getVideoData();
                if (data && typeof data.isLive === 'boolean') {
                    return data.isLive;
                }
            }
        } catch (e) {}

        const sourceVideo = document.querySelector('video');
        if (sourceVideo && sourceVideo.duration === Infinity) {
            return true;
        }

        if (player && player.classList.contains('ytp-live')) {
            return true;
        }

        return false;
    }

    // 建立安全的 SVG DOM 元素函式（放大 1.25 倍至 22.5px）
    function createSvgIcon(pathData) {
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('height', '22.5px');
        svg.setAttribute('width', '22.5px');
        svg.setAttribute('version', '1.1');
        svg.setAttribute('viewBox', '0 0 36 36');
        svg.style.cssText = 'display: block; margin: auto;';

        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        path.setAttribute('d', pathData);
        path.setAttribute('fill', 'currentColor');
        svg.appendChild(path);
        return svg;
    }

    // 專門建立粗圓潤風格的「回到頂端」SVG 圖示
    function createScrollTopSvgIcon() {
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('height', '22.5px');
        svg.setAttribute('width', '22.5px');
        svg.setAttribute('viewBox', '0 0 36 36');
        svg.style.cssText = 'display: block; margin: auto;';

        const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        g.setAttribute('fill', 'none');
        g.setAttribute('stroke', 'currentColor');
        g.setAttribute('stroke-width', '3.5');
        g.setAttribute('stroke-linecap', 'round');
        g.setAttribute('stroke-linejoin', 'round');

        // 頂部圓角橫條
        const lineTop = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        lineTop.setAttribute('x1', '8');
        lineTop.setAttribute('y1', '8');
        lineTop.setAttribute('x2', '28');
        lineTop.setAttribute('y2', '8');

        // 向上箭頭 (V型兩翼)
        const arrowHead = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
        arrowHead.setAttribute('points', '10,21 18,13 26,21');

        // 中央垂直粗直線
        const arrowBody = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        arrowBody.setAttribute('x1', '18');
        arrowBody.setAttribute('y1', '13');
        arrowBody.setAttribute('x2', '18');
        arrowBody.setAttribute('y2', '28');

        g.appendChild(lineTop);
        g.appendChild(arrowHead);
        g.appendChild(arrowBody);
        svg.appendChild(g);
        return svg;
    }

    // SVG 路徑定義
    const SUB_PATH = 'M9,5 C6.79,5 5,6.79 5,9 L5,27 C5,29.21 6.79,31 9,31 L27,31 C29.21,31 31,29.21 31,27 L31,9 C31,6.79 29.21,5 27,5 L9,5 Z M9,8 L27,8 C27.55,8 28,8.45 28,9 L28,27 C28,27.55 27.55,28 27,28 L9,28 C8.45,28 8,27.55 8,27 L8,9 C8,8.45 8.45,8 9,8 Z M11,12 C10.17,12 9.5,12.67 9.5,13.5 C9.5,14.33 10.17,15 11,15 L20,15 C20.83,15 21.5,14.33 21.5,13.5 C21.5,12.67 20.83,12 20,12 L11,12 Z M23.5,12 C22.67,12 22,12.67 22,13.5 C22,14.33 22.67,15 23.5,15 L25,15 C25.83,15 26.5,14.33 26.5,13.5 C26.5,12.67 25.83,12 25,12 L23.5,12 Z M11,16.5 C10.17,16.5 9.5,17.17 9.5,18 C9.5,18.83 10.17,19.5 11,19.5 L13.5,19.5 C14.33,19.5 15,18.83 15,18 C15,17.17 14.33,16.5 13.5,16.5 L11,16.5 Z M17,16.5 C16.17,16.5 15.5,17.17 15.5,18 C15.5,18.83 16.17,19.5 17,19.5 L25,19.5 C25.83,19.5 26.5,18.83 26.5,18 C26.5,17.17 25.83,16.5 25,16.5 L17,16.5 Z M11,21 C10.17,21 9.5,21.67 9.5,22.5 C9.5,23.33 10.17,24 11,24 L19,24 C19.83,24 20.5,23.33 20.5,22.5 C20.5,21.67 19.83,21 19,21 L11,21 Z M22.5,21 C21.67,21 21,21.67 21,22.5 C21,23.33 21.67,24 22.5,24 L25,24 C25.83,24 26.5,23.33 26.5,22.5 C26.5,21.67 25.83,21 25,21 L22.5,21 Z';
    const LOOP_PATH = 'M23,7.5 C23,7.5 23,5 23,5 L29,9.5 L23,14 L23,11.5 C16.5,11.5 11,14.5 8,20 C7.3,18.2 7,16.2 7,14 C7,8.5 13,7.5 23,7.5 Z M13,28.5 C13,28.5 13,31 13,31 L7,26.5 L13,22 L13,24.5 C19.5,24.5 25,21.5 28,16 C28.7,17.8 29,19.8 29,22 C29,27.5 23,28.5 13,28.5 Z';
    const AUTOPLAY_PATH = 'M21.5,9 C26.19,10.22 29.5,14.54 29.5,19.5 C29.5,25.3 24.8,30 19,30 C13.2,30 8.5,25.3 8.5,19.5 C8.5,14.82 11.56,10.85 15.8,9.55 L14,13.5 L20,10.5 L16.5,5 L14.9,8.55 C9.82,10.1 6,14.86 6,20 C6,26.63 11.37,32 18,32 C24.63,32 30,26.63 30,20 C30,14.42 26.21,9.51 21.5,9 Z M16,14.5 L23,19.5 L16,24.5 Z';
    const SPEED_DOWN_PATH = 'M19,11 L11,18 L19,25 Z M27,11 L19,18 L27,25 Z';
    const SPEED_UP_PATH = 'M17,11 L25,18 L17,25 Z M9,11 L17,18 L9,25 Z';

    function createFloatingContainer(aspectRatio) {
        currentWidth = Math.round(TARGET_HEIGHT * aspectRatio);

        if (floatingContainer) {
            floatingContainer.style.width = currentWidth + 'px';
            floatingContainer.style.height = TARGET_HEIGHT + 'px';
            if (canvas) {
                const dpr = window.devicePixelRatio || 1;
                canvas.width = currentWidth * dpr;
                canvas.height = TARGET_HEIGHT * dpr;
                ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            }
            updateButtonStates();
            updateSpeedDisplay();
            updateRWDLayout();
            return floatingContainer;
        }

        floatingContainer = document.createElement('div');
        floatingContainer.id = 'yt-custom-floating-player-firefox';
        floatingContainer.style.cssText = `
            position: fixed !important;
            bottom: 24px !important;
            right: 24px !important;
            width: ${currentWidth}px !important;
            height: ${TARGET_HEIGHT}px !important;
            z-index: 2147483647 !important;
            box-shadow: 0 12px 35px rgba(0,0,0,0.8) !important;
            border-radius: 12px !important;
            overflow: hidden !important;
            background: #000 !important;
            display: none !important;
            contain: layout style paint !important;
            isolation: isolate !important;
            transform: translateZ(0) !important;
            opacity: 0;
            transition: opacity 0.15s ease-in-out !important;
        `;

        // 樣式注入
        const styleTag = document.createElement('style');
        styleTag.textContent = `
            #yt-custom-floating-player-firefox .ytp-caption-window-container {
                position: absolute !important;
                left: 50% !important;
                bottom: 10px !important;
                width: 100% !important;
                transform-origin: bottom center !important;
            }
            #yt-custom-floating-player-firefox .ytp-caption-segment {
                font-size: 38px !important;
                line-height: normal !important;
            }
            #yt-custom-floating-player-firefox .yt-floating-time {
                position: absolute !important;
                top: 12px !important;
                left: 50% !important;
                transform: translateX(-50%) !important;
                height: 28px !important;
                line-height: 28px !important;
                z-index: 10 !important;
                color: rgba(255, 255, 255, 0.85) !important;
                font-family: Roboto, Arial, sans-serif !important;
                font-size: 13px !important;
                font-weight: 500 !important;
                letter-spacing: 0.5px !important;
                filter: drop-shadow(0px 1px 3px rgba(0,0,0,0.9)) !important;
                pointer-events: none !important;
                opacity: 0;
                transition: opacity 0.2s ease !important;
            }
            #yt-custom-floating-player-firefox:hover .yt-floating-time {
                opacity: 1 !important;
            }
            #yt-custom-floating-player-firefox .yt-floating-progress {
                opacity: 0 !important;
                height: 5px !important;
                background: rgba(142, 68, 173, 0.3) !important;
                transition: opacity 0.2s ease, height 0.15s ease !important;
            }
            #yt-custom-floating-player-firefox:hover .yt-floating-progress {
                opacity: 1 !important;
            }
            #yt-custom-floating-player-firefox .yt-floating-progress:hover,
            #yt-custom-floating-player-firefox .yt-floating-progress.dragging {
                height: 10px !important;
            }
            #yt-custom-floating-player-firefox .yt-floating-btn,
            #yt-custom-floating-player-firefox .yt-speed-control {
                opacity: 0 !important;
                visibility: hidden !important;
                filter: drop-shadow(0px 2px 4px rgba(0,0,0,0.9));
                transition: opacity 0.2s ease, visibility 0.2s ease, transform 0.1s ease !important;
            }
            #yt-custom-floating-player-firefox:hover .yt-floating-btn,
            #yt-custom-floating-player-firefox:hover .yt-speed-control {
                opacity: 1 !important;
                visibility: visible !important;
            }
            #yt-custom-floating-player-firefox .yt-floating-btn:hover,
            #yt-custom-floating-player-firefox .yt-speed-btn:hover {
                transform: scale(1.15);
            }
            .yt-floating-tooltip {
                position: absolute;
                background: rgba(28, 28, 28, 0.95);
                color: #fff;
                padding: 4px 8px;
                border-radius: 4px;
                font-size: 11px;
                font-family: Roboto, Arial, sans-serif;
                white-space: nowrap;
                pointer-events: none;
                z-index: 20;
                opacity: 0;
                transition: opacity 0.15s ease;
            }
            .yt-speed-control {
                position: absolute;
                height: 28px;
                z-index: 10;
                display: flex;
                align-items: center;
                gap: 2px;
                color: rgba(255, 255, 255, 0.85);
                font-family: Roboto, Arial, sans-serif;
                font-size: 12px;
                font-weight: 500;
                cursor: default;
                user-select: none;
            }
            .yt-speed-btn {
                width: 28px;
                height: 28px;
                cursor: pointer;
                display: flex;
                align-items: center;
                justify-content: center;
                color: rgba(255, 255, 255, 0.7);
                transition: color 0.15s ease, transform 0.1s ease;
            }
            .yt-speed-btn:hover {
                color: rgba(255, 255, 255, 1);
            }
            .yt-speed-val {
                width: 46px;
                height: 28px;
                line-height: 28px;
                text-align: center;
                cursor: pointer;
                background: rgba(255, 255, 255, 0.12);
                border: 1px solid rgba(255, 255, 255, 0.2);
                border-radius: 6px;
                color: rgba(255, 255, 255, 0.9);
                font-size: 11px;
                font-weight: 600;
                box-sizing: border-box;
                transition: background 0.15s ease, border-color 0.15s ease, color 0.15s ease;
            }
            .yt-speed-val:hover {
                background: rgba(155, 89, 182, 0.3);
                border-color: rgba(155, 89, 182, 0.6);
                color: #fff;
            }
        `;
        document.head.appendChild(styleTag);

        // 底層 Canvas
        canvas = document.createElement('canvas');
        const dpr = window.devicePixelRatio || 1;
        canvas.width = currentWidth * dpr;
        canvas.height = TARGET_HEIGHT * dpr;
        canvas.style.cssText = `
            width: 100% !important;
            height: 100% !important;
            display: block !important;
            background: #000 !important;
            position: absolute !important;
            top: 0 !important;
            left: 0 !important;
            z-index: 1 !important;
        `;
        ctx = canvas.getContext('2d', { alpha: false });
        if (dpr > 1) {
            ctx.scale(dpr, dpr);
        }
        floatingContainer.appendChild(canvas);

        // 上方正中央時間顯示文字
        timeDisplay = document.createElement('div');
        timeDisplay.className = 'yt-floating-time';
        timeDisplay.textContent = '00:00 / 00:00';
        floatingContainer.appendChild(timeDisplay);

        // 左側按鈕 1：字幕開關
        subBtn = document.createElement('div');
        subBtn.className = 'yt-floating-btn';
        subBtn.appendChild(createSvgIcon(SUB_PATH));
        subBtn.style.cssText = `
            position: absolute; z-index: 10;
            width: 28px; height: 28px; cursor: pointer; box-sizing: border-box;
            display: flex; align-items: center; justify-content: center;
            color: rgba(255, 255, 255, 0.4);
        `;
        subTooltip = document.createElement('div');
        subTooltip.className = 'yt-floating-tooltip';
        subTooltip.textContent = '開啟字幕';
        floatingContainer.appendChild(subTooltip);

        subBtn.addEventListener('mouseenter', () => { subTooltip.style.opacity = '1'; });
        subBtn.addEventListener('mouseleave', () => { subTooltip.style.opacity = '0'; });
        subBtn.addEventListener('click', (e) => { e.stopPropagation(); toggleSubtitles(); });
        floatingContainer.appendChild(subBtn);

        // 左側按鈕 2：單曲循環開關 (Repeat)
        loopBtn = document.createElement('div');
        loopBtn.className = 'yt-floating-btn';
        loopBtn.appendChild(createSvgIcon(LOOP_PATH));
        loopBtn.style.cssText = `
            position: absolute; z-index: 10;
            width: 28px; height: 28px; cursor: pointer; box-sizing: border-box;
            display: flex; align-items: center; justify-content: center;
            color: rgba(255, 255, 255, 0.4);
        `;
        loopTooltip = document.createElement('div');
        loopTooltip.className = 'yt-floating-tooltip';
        loopTooltip.textContent = '單曲循環：關';
        floatingContainer.appendChild(loopTooltip);

        loopBtn.addEventListener('mouseenter', () => { loopTooltip.style.opacity = '1'; });
        loopBtn.addEventListener('mouseleave', () => { loopTooltip.style.opacity = '0'; });
        loopBtn.addEventListener('click', (e) => { e.stopPropagation(); toggleVideoLoop(); });
        floatingContainer.appendChild(loopBtn);

        // 左側按鈕 3：回到頂端（套用無外圈、粗圓潤風格 SVG）
        scrollTopBtn = document.createElement('div');
        scrollTopBtn.className = 'yt-floating-btn';
        scrollTopBtn.appendChild(createScrollTopSvgIcon());
        scrollTopBtn.style.cssText = `
            position: absolute; z-index: 10;
            width: 28px; height: 28px; cursor: pointer; box-sizing: border-box;
            display: flex; align-items: center; justify-content: center;
            color: rgba(255, 255, 255, 0.75);
        `;
        scrollTopTooltip = document.createElement('div');
        scrollTopTooltip.className = 'yt-floating-tooltip';
        scrollTopTooltip.textContent = '回到頂端';
        floatingContainer.appendChild(scrollTopTooltip);

        scrollTopBtn.addEventListener('mouseenter', () => { scrollTopTooltip.style.opacity = '1'; });
        scrollTopBtn.addEventListener('mouseleave', () => { scrollTopTooltip.style.opacity = '0'; });
        scrollTopBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            window.scrollTo({ top: 0, behavior: 'smooth' });
        });
        floatingContainer.appendChild(scrollTopBtn);

        // 右側按鈕：自動播放開關
        autoPlayBtn = document.createElement('div');
        autoPlayBtn.className = 'yt-floating-btn';
        autoPlayBtn.appendChild(createSvgIcon(AUTOPLAY_PATH));
        autoPlayBtn.style.cssText = `
            position: absolute; z-index: 10;
            width: 28px; height: 28px; cursor: pointer; box-sizing: border-box;
            display: flex; align-items: center; justify-content: center;
        `;
        autoPlayTooltip = document.createElement('div');
        autoPlayTooltip.className = 'yt-floating-tooltip';
        autoPlayTooltip.textContent = '自動播放';
        floatingContainer.appendChild(autoPlayTooltip);

        autoPlayBtn.addEventListener('mouseenter', () => { autoPlayTooltip.style.opacity = '1'; });
        autoPlayBtn.addEventListener('mouseleave', () => { autoPlayTooltip.style.opacity = '0'; });
        autoPlayBtn.addEventListener('click', (e) => { e.stopPropagation(); toggleAutoplay(); });
        floatingContainer.appendChild(autoPlayBtn);

        // 速度控制元件：SVG 減速 + 固定寬度數值框 + SVG 加速
        speedControlContainer = document.createElement('div');
        speedControlContainer.className = 'yt-speed-control';

        speedDownBtn = document.createElement('div');
        speedDownBtn.className = 'yt-speed-btn';
        speedDownBtn.appendChild(createSvgIcon(SPEED_DOWN_PATH));

        speedDownTooltip = document.createElement('div');
        speedDownTooltip.className = 'yt-floating-tooltip';
        speedDownTooltip.textContent = '減速 0.25x';
        floatingContainer.appendChild(speedDownTooltip);

        speedDownBtn.addEventListener('mouseenter', () => {
            if (!speedControlContainer) return;
            const rect = speedDownBtn.getBoundingClientRect();
            const containerRect = floatingContainer.getBoundingClientRect();
            speedDownTooltip.style.top = (rect.bottom - containerRect.top + 4) + 'px';
            speedDownTooltip.style.left = (rect.left - containerRect.left - 10) + 'px';
            speedDownTooltip.style.opacity = '1';
        });
        speedDownBtn.addEventListener('mouseleave', () => { speedDownTooltip.style.opacity = '0'; });

        speedTextDisplay = document.createElement('div');
        speedTextDisplay.className = 'yt-speed-val';
        speedTextDisplay.textContent = '1.0x';

        speedTextTooltip = document.createElement('div');
        speedTextTooltip.className = 'yt-floating-tooltip';
        speedTextTooltip.textContent = '重置為 1.0x';
        floatingContainer.appendChild(speedTextTooltip);

        speedTextDisplay.addEventListener('mouseenter', () => {
            if (!speedControlContainer) return;
            const rect = speedTextDisplay.getBoundingClientRect();
            const containerRect = floatingContainer.getBoundingClientRect();
            speedTextTooltip.style.top = (rect.bottom - containerRect.top + 4) + 'px';
            speedTextTooltip.style.left = (rect.left - containerRect.left - 8) + 'px';
            speedTextTooltip.style.opacity = '1';
        });
        speedTextDisplay.addEventListener('mouseleave', () => { speedTextTooltip.style.opacity = '0'; });

        speedUpBtn = document.createElement('div');
        speedUpBtn.className = 'yt-speed-btn';
        speedUpBtn.appendChild(createSvgIcon(SPEED_UP_PATH));

        speedUpTooltip = document.createElement('div');
        speedUpTooltip.className = 'yt-floating-tooltip';
        speedUpTooltip.textContent = '加速 0.25x';
        floatingContainer.appendChild(speedUpTooltip);

        // 僅針對最右側快進（加速）按鈕的 Tooltip 進行左偏處理，防止超出視窗
        speedUpBtn.addEventListener('mouseenter', () => {
            if (!speedControlContainer) return;
            const rect = speedUpBtn.getBoundingClientRect();
            const containerRect = floatingContainer.getBoundingClientRect();
            speedUpTooltip.style.top = (rect.bottom - containerRect.top + 4) + 'px';
            speedUpTooltip.style.left = (rect.right - containerRect.left - 75) + 'px';
            speedUpTooltip.style.opacity = '1';
        });
        speedUpBtn.addEventListener('mouseleave', () => { speedUpTooltip.style.opacity = '0'; });

        speedDownBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            changeVideoSpeed(-0.25);
        });

        speedUpBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            changeVideoSpeed(0.25);
        });

        speedTextDisplay.addEventListener('click', (e) => {
            e.stopPropagation();
            setVideoSpeed(1.0);
        });

        speedControlContainer.appendChild(speedDownBtn);
        speedControlContainer.appendChild(speedTextDisplay);
        speedControlContainer.appendChild(speedUpBtn);
        floatingContainer.appendChild(speedControlContainer);

        // 自製拖曳進度條
        progressBar = document.createElement('div');
        progressBar.className = 'yt-floating-progress';
        progressBar.style.cssText = `
            position: absolute !important; bottom: 0 !important; left: 0 !important;
            width: 100% !important; z-index: 5 !important;
            cursor: pointer;
        `;
        progressFilled = document.createElement('div');
        progressFilled.style.cssText = `
            width: 0%; height: 100%;
            background: linear-gradient(90deg, rgba(142, 68, 173, 0.85), rgba(155, 89, 182, 0.95));
            pointer-events: none;
        `;
        progressBar.appendChild(progressFilled);

        const updateVideoProgress = (e) => {
            const sourceVideo = document.querySelector('video');
            if (!sourceVideo || isYouTubeLive() || !sourceVideo.duration) return;
            const rect = progressBar.getBoundingClientRect();
            let clickX = e.clientX - rect.left;
            clickX = Math.max(0, Math.min(clickX, rect.width));
            const percentage = clickX / rect.width;
            sourceVideo.currentTime = percentage * sourceVideo.duration;
            progressFilled.style.width = (percentage * 100) + '%';
        };

        progressBar.addEventListener('mousedown', (e) => {
            if (isYouTubeLive()) return;
            isDragging = true;
            progressBar.classList.add('dragging');
            updateVideoProgress(e);
        });
        window.addEventListener('mousemove', (e) => {
            if (isDragging) updateVideoProgress(e);
        });
        window.addEventListener('mouseup', () => {
            if (isDragging) {
                isDragging = false;
                progressBar.classList.remove('dragging');
            }
        });
        floatingContainer.appendChild(progressBar);

        // 畫面切成三等份互動層（導入 0.5 秒內防暫停保護機制）
        const interactionLayer = document.createElement('div');
        interactionLayer.style.cssText = `
            position: absolute !important; top: 0 !important; left: 0 !important;
            width: 100% !important; height: calc(100% - 5px) !important; z-index: 2 !important;
            display: flex; cursor: pointer;
        `;
        const leftArea = document.createElement('div');
        const middleArea = document.createElement('div');
        const rightArea = document.createElement('div');
        leftArea.style.cssText = 'flex: 1; height: 100%;';
        middleArea.style.cssText = 'flex: 1; height: 100%;';
        rightArea.style.cssText = 'flex: 1; height: 100%;';

        let leftTimer = null, midTimer = null, rightTimer = null;

        leftArea.addEventListener('click', () => {
            if (leftTimer) clearTimeout(leftTimer);
            leftTimer = setTimeout(() => {
                if (Date.now() - lastActionTime < 500) return;
                togglePlayPause();
            }, 200);
        });
        leftArea.addEventListener('dblclick', (e) => {
            e.stopPropagation();
            if (leftTimer) clearTimeout(leftTimer);
            lastActionTime = Date.now();
            const sourceVideo = document.querySelector('video');
            if (sourceVideo) {
                sourceVideo.currentTime = Math.max(0, sourceVideo.currentTime - 5);
                showFeedbackAnimation(floatingContainer, '-5s');
                if (sourceVideo.paused) sourceVideo.play();
            }
        });

        middleArea.addEventListener('click', () => {
            if (midTimer) clearTimeout(midTimer);
            midTimer = setTimeout(() => {
                if (Date.now() - lastActionTime < 500) return;
                togglePlayPause();
            }, 200);
        });
        middleArea.addEventListener('dblclick', (e) => {
            e.stopPropagation();
            if (midTimer) clearTimeout(midTimer);
            toggleFullScreen();
        });

        rightArea.addEventListener('click', () => {
            if (rightTimer) clearTimeout(rightTimer);
            rightTimer = setTimeout(() => {
                if (Date.now() - lastActionTime < 500) return;
                togglePlayPause();
            }, 200);
        });
        rightArea.addEventListener('dblclick', (e) => {
            e.stopPropagation();
            if (rightTimer) clearTimeout(rightTimer);
            lastActionTime = Date.now();
            const sourceVideo = document.querySelector('video');
            if (sourceVideo) {
                const maxTime = isYouTubeLive() ? (sourceVideo.currentTime + 5) : (sourceVideo.duration || sourceVideo.currentTime + 5);
                sourceVideo.currentTime = Math.min(maxTime, sourceVideo.currentTime + 5);
                showFeedbackAnimation(floatingContainer, '+5s');
                if (sourceVideo.paused) sourceVideo.play();
            }
        });

        interactionLayer.appendChild(leftArea);
        interactionLayer.appendChild(middleArea);
        interactionLayer.appendChild(rightArea);
        floatingContainer.appendChild(interactionLayer);

        document.body.appendChild(floatingContainer);
        updateButtonStates();
        updateSpeedDisplay();
        updateRWDLayout();
        return floatingContainer;
    }

    // RWD 動態排版更新函式
    function updateRWDLayout() {
        if (!subBtn || !loopBtn || !scrollTopBtn || !autoPlayBtn || !speedControlContainer) return;

        const isNarrow = currentWidth < 480; // 寬度小於 480px 觸發響應式垂直排列

        if (isNarrow) {
            // 左側垂直排列：字幕 -> 單曲循環 -> 回到頂端
            subBtn.style.left = '12px';
            subBtn.style.top = '12px';
            if (subTooltip) subTooltip.style.cssText = 'top: 44px; left: 12px;';

            loopBtn.style.left = '12px';
            loopBtn.style.top = '44px';
            if (loopTooltip) loopTooltip.style.cssText = 'top: 76px; left: 12px;';

            scrollTopBtn.style.left = '12px';
            scrollTopBtn.style.top = '76px';
            if (scrollTopTooltip) scrollTopTooltip.style.cssText = 'top: 108px; left: 12px;';

            // 右側：自動播放與速度控制器
            autoPlayBtn.style.right = '12px';
            autoPlayBtn.style.top = '12px';
            if (autoPlayTooltip) autoPlayTooltip.style.cssText = 'top: 44px; right: 12px;';

            speedControlContainer.style.right = '12px';
            speedControlContainer.style.top = '44px';
        } else {
            // 寬螢幕水平排列：依序排列間距 8px
            subBtn.style.left = '12px';
            subBtn.style.top = '12px';
            if (subTooltip) subTooltip.style.cssText = 'top: 44px; left: 12px;';

            loopBtn.style.left = '48px'; // 12 + 28 + 8
            loopBtn.style.top = '12px';
            if (loopTooltip) loopTooltip.style.cssText = 'top: 44px; left: 48px;';

            scrollTopBtn.style.left = '84px'; // 48 + 28 + 8
            scrollTopBtn.style.top = '12px';
            if (scrollTopTooltip) scrollTopTooltip.style.cssText = 'top: 44px; left: 84px;';

            autoPlayBtn.style.right = '12px';
            autoPlayBtn.style.top = '12px';
            if (autoPlayTooltip) autoPlayTooltip.style.cssText = 'top: 44px; right: 12px;';

            speedControlContainer.style.right = '48px';
            speedControlContainer.style.top = '12px';
        }
    }

    // 變更影片播放速度函式
    function changeVideoSpeed(delta) {
        const sourceVideo = document.querySelector('video');
        if (!sourceVideo) return;
        let newSpeed = Math.round((sourceVideo.playbackRate + delta) * 100) / 100;
        if (newSpeed < 0.25) newSpeed = 0.25;
        if (newSpeed > 4.0) newSpeed = 4.0;
        sourceVideo.playbackRate = newSpeed;
        updateSpeedDisplay();
        showFeedbackAnimation(floatingContainer, newSpeed.toFixed(2) + 'x');
    }

    function setVideoSpeed(speed) {
        const sourceVideo = document.querySelector('video');
        if (!sourceVideo) return;
        sourceVideo.playbackRate = speed;
        updateSpeedDisplay();
        showFeedbackAnimation(floatingContainer, speed.toFixed(1) + 'x');
    }

    function updateSpeedDisplay() {
        if (!speedControlContainer || !speedTextDisplay) return;

        // 若為直播影片，直接隱藏速度控制器
        if (isYouTubeLive()) {
            speedControlContainer.style.display = 'none';
            return;
        } else {
            speedControlContainer.style.display = 'flex';
        }

        const sourceVideo = document.querySelector('video');
        const rate = sourceVideo ? sourceVideo.playbackRate : 1.0;
        speedTextDisplay.textContent = `${rate.toFixed(2).replace(/\.?0+$/, '')}x`;
    }

    setInterval(updateSpeedDisplay, 1000);

    function togglePlayPause() {
        const sourceVideo = document.querySelector('video');
        if (sourceVideo) {
            if (sourceVideo.paused) sourceVideo.play();
            else sourceVideo.pause();
        }
    }

    function toggleFullScreen() {
        const playerElem = document.querySelector('#movie_player');
        if (playerElem) {
            const fsBtn = playerElem.querySelector('.ytp-fullscreen-button');
            if (fsBtn) fsBtn.click();
        }
    }

    function toggleSubtitles() {
        const subBtnYT = document.querySelector('.ytp-subtitles-button');
        if (subBtnYT) {
            subBtnYT.click();
            setTimeout(updateButtonStates, 100);
        }
    }

    function toggleVideoLoop() {
        const sourceVideo = document.querySelector('video');
        if (sourceVideo) {
            sourceVideo.loop = !sourceVideo.loop;
            updateButtonStates();
            showFeedbackAnimation(floatingContainer, sourceVideo.loop ? '循環播放：開' : '循環播放：關');
        }
    }

    function toggleAutoplay() {
        const autoPlayBtnYT = document.querySelector('.ytp-autonav-toggle-button');
        if (autoPlayBtnYT) {
            autoPlayBtnYT.click();
        } else {
            const altToggle = document.querySelector('tp-yt-paper-toggle-button#toggle, ytd-compact-autoplay-renderer #endpoint');
            if (altToggle) altToggle.click();
        }
        setTimeout(updateButtonStates, 150);
    }

    function updateButtonStates() {
        try {
            if (!subBtn || !loopBtn || !autoPlayBtn || !floatingContainer) return;

            // 字幕開關狀態
            const subBtnYT = document.querySelector('.ytp-subtitles-button');
            const isSubOn = subBtnYT && subBtnYT.getAttribute('aria-pressed') === 'true';
            subBtn.style.color = isSubOn ? 'rgba(255, 255, 255, 0.95)' : 'rgba(255, 255, 255, 0.4)';
            if (subTooltip) {
                subTooltip.textContent = isSubOn ? '關閉字幕' : '開啟字幕';
            }

            // 單曲循環狀態
            const sourceVideo = document.querySelector('video');
            const isLoopOn = sourceVideo && sourceVideo.loop;
            loopBtn.style.color = isLoopOn ? 'rgba(255, 255, 255, 0.95)' : 'rgba(255, 255, 255, 0.4)';
            if (loopTooltip) {
                loopTooltip.textContent = isLoopOn ? '單曲循環：開' : '單曲循環：關';
            }

            // 自動播放狀態
            const autoPlayBtnYT = document.querySelector('.ytp-autonav-toggle-button');
            let isAutoPlayOn = false;
            if (autoPlayBtnYT) {
                const checked = autoPlayBtnYT.getAttribute('aria-checked');
                const pressed = autoPlayBtnYT.getAttribute('aria-pressed');
                isAutoPlayOn = (checked === 'true' || pressed === 'true');
            } else {
                const altToggle = document.querySelector('tp-yt-paper-toggle-button[aria-pressed="true"]#toggle');
                isAutoPlayOn = (altToggle !== null);
            }

            autoPlayBtn.style.color = isAutoPlayOn ? 'rgba(255, 255, 255, 0.95)' : 'rgba(255, 255, 255, 0.4)';
            if (autoPlayTooltip) {
                autoPlayTooltip.textContent = isAutoPlayOn ? '自動播放：開' : '自動播放：關';
            }
        } catch (e) {
            // 安全防呆
        }
    }

    setInterval(updateButtonStates, 1000);

    function showFeedbackAnimation(container, text) {
        const existing = container.querySelector('.yt-feedback-badge');
        if (existing) existing.remove();

        const badge = document.createElement('div');
        badge.className = 'yt-feedback-badge';
        badge.textContent = text;
        badge.style.cssText = `
            position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%);
            background: rgba(0,0,0,0.75); color: #fff; padding: 6px 14px;
            border-radius: 20px; font-size: 16px; font-weight: bold; z-index: 10;
            pointer-events: none; animation: fadeInOut 0.6s ease forwards;
        `;

        if (!container.querySelector('#yt-feedback-style')) {
            const style = document.createElement('style');
            style.id = 'yt-feedback-style';
            style.textContent = `
                @keyframes fadeInOut {
                    0% { opacity: 0; transform: translate(-50%, -50%) scale(0.8); }
                    50% { opacity: 1; transform: translate(-50%, -50%) scale(1.1); }
                    100% { opacity: 0; transform: translate(-50%, -50%) scale(1); }
                }
            `;
            document.head.appendChild(style);
        }

        container.appendChild(badge);
        setTimeout(() => badge.remove(), 600);
    }

    function createPlaceholder() {
        if (placeholder) return placeholder;
        placeholder = document.createElement('div');
        placeholder.id = 'yt-player-placeholder';
        placeholder.style.display = 'none';
        return placeholder;
    }

    function checkScroll() {
        const playerElem = document.querySelector('#movie_player') || document.querySelector('.html5-video-player');
        if (!playerElem || !location.pathname.startsWith('/watch')) {
            if (isFloating) restorePlayer();
            return;
        }

        const rect = playerElem.getBoundingClientRect();
        if (rect.bottom < 0 && !isFloating) {
            enableFloating(playerElem);
        } else if (rect.top >= 0 && isFloating) {
            restorePlayer();
        }
    }

    function startCanvasSync(sourceVideo) {
        function render() {
            if (!isFloating) return;
            if (sourceVideo.readyState >= 2) {
                if (floatingContainer && ctx) {
                    ctx.fillStyle = '#000';
                    ctx.fillRect(0, 0, currentWidth, TARGET_HEIGHT);

                    const videoW = sourceVideo.videoWidth || playerElemWidth() || 16;
                    const videoH = sourceVideo.videoHeight || 9;
                    const videoAspect = videoW / videoH;

                    const expectedWidth = Math.round(TARGET_HEIGHT * videoAspect);
                    if (currentWidth !== expectedWidth) {
                        currentWidth = expectedWidth;
                        floatingContainer.style.width = currentWidth + 'px';
                        const dpr = window.devicePixelRatio || 1;
                        canvas.width = currentWidth * dpr;
                        canvas.height = TARGET_HEIGHT * dpr;
                        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
                        updateRWDLayout();
                    }

                    let drawW = currentWidth;
                    let drawH = TARGET_HEIGHT;
                    let offsetX = 0;
                    let offsetY = 0;

                    if (videoAspect > (currentWidth / TARGET_HEIGHT)) {
                        drawH = currentWidth / videoAspect;
                        offsetY = (TARGET_HEIGHT - drawH) / 2;
                    } else {
                        drawW = TARGET_HEIGHT * videoAspect;
                        offsetX = (currentWidth - drawW) / 2;
                    }

                    ctx.drawImage(sourceVideo, offsetX, offsetY, drawW, drawH);
                }

                // 智慧時間戳記與官方 API 直播判定
                if (timeDisplay && sourceVideo) {
                    const currentStr = formatTime(sourceVideo.currentTime);
                    if (isYouTubeLive()) {
                        timeDisplay.textContent = `${currentStr} / LIVE`;
                        if (progressBar) progressBar.style.pointerEvents = 'none';
                    } else {
                        const durationStr = formatTime(sourceVideo.duration);
                        timeDisplay.textContent = `${currentStr} / ${durationStr}`;
                        if (progressBar) progressBar.style.pointerEvents = 'auto';

                        if (progressFilled && sourceVideo.duration && !isDragging) {
                            const percent = (sourceVideo.currentTime / sourceVideo.duration) * 100;
                            progressFilled.style.width = percent + '%';
                        }
                    }
                }
            }
            animId = requestAnimationFrame(render);
        }
        render();
    }

    function playerElemWidth() {
        const p = document.querySelector('#movie_player');
        return p ? p.clientWidth : 640;
    }

    function enableFloating(playerElem) {
        if (isFloating) return;

        const sourceVideo = playerElem.querySelector('video');
        if (!sourceVideo) return;

        const originalParent = playerElem.parentNode;
        if (!originalParent) return;

        const videoWidth = sourceVideo.videoWidth || 16;
        const videoHeight = sourceVideo.videoHeight || 9;
        const aspectRatio = videoWidth / videoHeight;

        createPlaceholder();
        originalParent.insertBefore(placeholder, playerElem);
        placeholder.style.width = playerElem.offsetWidth + 'px';
        placeholder.style.height = playerElem.offsetHeight + 'px';
        placeholder.style.display = 'block';

        captionsContainer = playerElem.querySelector('.ytp-caption-window-container');
        const container = createFloatingContainer(aspectRatio);

        if (captionsContainer) {
            captionsContainer.style.cssText += `
                position: absolute !important; left: 50% !important; bottom: 10px !important;
                width: 100% !important; z-index: 3 !important;
                transform: translateX(-50%) scale(0.375) !important;
                transform-origin: bottom center !important;
            `;
            container.appendChild(captionsContainer);
        }

        playerElem.style.cssText += `
            position: absolute !important; opacity: 0 !important;
            pointer-events: none !important; z-index: -999 !important;
        `;

        container.style.setProperty('display', 'block', 'important');
        requestAnimationFrame(() => {
            container.style.opacity = '1';
        });

        isFloating = true;
        startCanvasSync(sourceVideo);

        setTimeout(() => {
            if (isFloating && sourceVideo) {
                const w = sourceVideo.videoWidth || 16;
                const h = sourceVideo.videoHeight || 9;
                createFloatingContainer(w / h);
            }
        }, 50);
    }

    function restorePlayer() {
        if (!isFloating) return;

        if (animId) {
            cancelAnimationFrame(animId);
            animId = null;
        }

        const playerElem = document.querySelector('#movie_player') || document.querySelector('.html5-video-player');
        if (playerElem) {
            if (captionsContainer) {
                captionsContainer.style.cssText = '';
                playerElem.appendChild(captionsContainer);
            }
            playerElem.style.position = '';
            playerElem.style.opacity = '';
            playerElem.style.pointerEvents = '';
            playerElem.style.zIndex = '';
        }

        if (placeholder && placeholder.parentNode) {
            placeholder.style.display = 'none';
        }

        if (floatingContainer) {
            floatingContainer.style.opacity = '0';
            setTimeout(() => {
                if (!isFloating && floatingContainer) {
                    floatingContainer.style.setProperty('display', 'none', 'important');
                }
            }, 150);
        }

        isFloating = false;
    }

    let ticking = false;
    window.addEventListener('scroll', () => {
        if (!ticking) {
            window.requestAnimationFrame(() => {
                checkScroll();
                ticking = false;
            });
            ticking = true;
        }
    }, { passive: true });

    let lastUrl = location.href;
    new MutationObserver(() => {
        if (location.href !== lastUrl) {
            lastUrl = location.href;
            if (isFloating) {
                restorePlayer();
            }
        }
    }).observe(document, { subtree: true, childList: true });

})();

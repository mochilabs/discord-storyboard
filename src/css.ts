/** Styles for rendered screens. Every rule is under .dsb, so they do not touch the rest of a page. */
export const css = `
.dsb{box-sizing:border-box;width:var(--dsb-width,460px);color:#dfe0e2;font:16px/1.375 "gg sans","Noto Sans","Noto Sans KR","Noto Sans CJK KR","Apple SD Gothic Neo","Malgun Gothic",system-ui,sans-serif;text-align:left;overflow-wrap:anywhere;color-scheme:dark}
.dsb *,.dsb *::before,.dsb *::after{box-sizing:border-box}
.dsb.message{background:#1a1a1e;border-radius:10px;padding:12px;display:flex;flex-direction:column;gap:8px}
.dsb b{font-weight:600;color:#fbfbfb}
.dsb small{display:block;font-size:13px;line-height:1.3;color:#949398}
.dsb img.emoji{width:1.375em;height:1.375em;object-fit:contain;vertical-align:-.3em}
.dsb .icon{width:16px;height:16px;flex:none;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.dsb .icon.big{width:28px;height:28px}
.dsb .author{display:flex;align-items:center;gap:8px}
.dsb .avatar{width:36px;height:36px;border-radius:50%;background:#5865f2;flex:none;object-fit:cover}
.dsb .badge{background:#5865f2;color:#fff;font-size:10px;font-weight:700;border-radius:4px;padding:1px 4px}
.dsb .ephemeral{font-size:12px;color:#949398}

.dsb .text>.h1,.dsb .text>.h2,.dsb .text>.h3{font-weight:700;color:#fbfbfb;margin:12px 0 6px}
.dsb .h1{font-size:24px;font-weight:700}.dsb .h2{font-size:20px;font-weight:700}.dsb .h3{font-size:16px;font-weight:700}
.dsb .text>:first-child{margin-top:0}.dsb .text>:last-child{margin-bottom:0}
.dsb .subtext{font-size:13px;line-height:1.3;color:#949398}.dsb .subtext img.emoji{width:1.2em;height:1.2em;vertical-align:-.22em}
.dsb blockquote{margin:2px 0;padding-left:12px;border-left:4px solid #4a4a52;border-radius:2px}
.dsb .li{position:relative;padding-left:18px}.dsb .li.wide{padding-left:27px}.dsb .li.d1{margin-left:18px}.dsb .li.d2{margin-left:36px}.dsb .marker{position:absolute;left:2px}
.dsb .gap{height:.9em}
.dsb code{background:#111114;border:1px solid #2c2c31;border-radius:4px;padding:0 3px;font:13.5px/1.4 ui-monospace,"DejaVu Sans Mono",Menlo,Consolas,monospace}
.dsb pre{margin:4px 0;background:#111114;border:1px solid #2c2c31;border-radius:6px;padding:8px 10px;white-space:pre-wrap;font:13.5px/1.4 ui-monospace,"DejaVu Sans Mono",Menlo,Consolas,monospace}
.dsb .mention{background:#2f3150;color:#b4bcfa;border-radius:3px;padding:0 2px;font-weight:500}
.dsb .time{background:#303036;border-radius:3px;padding:0 2px}
.dsb .link{color:#5ea7fa}
.dsb .spoiler{background:#4a4a52;border-radius:3px;color:transparent}.dsb .spoiler *{visibility:hidden}.dsb .spoiler:hover{color:inherit}.dsb .spoiler:hover *{visibility:visible}

.dsb .container{background:#252429;border:1px solid #38373c;border-radius:8px;padding:16px;display:flex;flex-direction:column;gap:8px}
.dsb .container.accent{border-left-width:4px;padding-left:13px}
.dsb .row{display:flex;flex-wrap:wrap;gap:8px}
.dsb .btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:32px;min-width:60px;padding:0 14px;border-radius:8px;border:1px solid #39383d;background:#333237;color:#dfe0e2;font-size:14px;font-weight:500;line-height:1;white-space:nowrap;flex:none}
.dsb .btn.s1{background:#5865f2;border-color:#6571f3;color:#fff}.dsb .btn.s3{background:#248046;border-color:#35894f;color:#fff}.dsb .btn.s4{background:#d22d39;border-color:#d64049;color:#fff}.dsb .btn.s6{background:#5865f2;border-color:#6571f3;color:#fff}
.dsb .off{opacity:.45}
.dsb .btn-emoji{font-size:17px;display:inline-flex}.dsb .btn img.emoji{width:20px;height:20px}

.dsb .select{position:relative;width:100%;min-width:0}
.dsb .select-box{display:flex;align-items:center;gap:8px;min-height:40px;padding:4px 12px;border-radius:8px;border:1px solid #39383d;background:#201f24;font-size:15px;list-style:none;cursor:default}
.dsb summary{cursor:pointer}.dsb summary::-webkit-details-marker{display:none}.dsb summary::marker{content:""}
.dsb .value{flex:1;min-width:0;display:flex;flex-wrap:wrap;gap:4px;align-items:center}
.dsb .ph{color:#949398}
.dsb .tag{background:#38373c;border-radius:4px;padding:1px 6px}
.dsb .select .chevron{color:#dfe0e2;width:18px;height:18px}
.dsb.message .select .ph{color:#b5b4bb}
.dsb .menu{position:absolute;z-index:5;left:0;right:0;top:calc(100% + 4px);background:#252429;border:1px solid #3e3d44;border-radius:8px;padding:6px;box-shadow:0 8px 24px #0008;max-height:320px;overflow:auto}
.dsb .option{display:flex;align-items:center;gap:12px;padding:8px 10px;min-height:38px;border-radius:5px;font-size:15px}.dsb .option:hover{background:#333237}
.dsb .option.danger,.dsb .option.danger b{color:#fa777c}
.dsb .overflow{position:relative;flex:none}.dsb .overflow>.btn{min-width:32px;padding:0 8px;list-style:none}.dsb .overflow>.menu{left:auto;width:240px}
.dsb .group+.group{border-top:1px solid #3e3d44;margin-top:4px;padding-top:4px}.dsb .group-label{font-size:12px;font-weight:600;color:#949398;padding:4px 8px}

.dsb .section{display:flex;align-items:flex-start;gap:12px}
.dsb .section-text{flex:1;min-width:0;display:flex;flex-direction:column;gap:8px}
.dsb .thumb{width:85px;height:85px;flex:none;border-radius:8px;overflow:hidden}
.dsb .thumb.size2,.dsb .thumb.size3{width:64px;height:64px}.dsb .thumb.size4{width:48px;height:48px}
.dsb .thumb img,.dsb .shot img{width:100%;height:100%;object-fit:cover;display:block}
.dsb .placeholder{display:flex;align-items:center;justify-content:center;width:100%;height:100%;min-height:inherit;padding:4px;background:#3a3f6b;color:#c9cdfb;font-size:12px;text-align:center;overflow:hidden}
.dsb .gallery{display:flex;flex-direction:column;gap:4px;border-radius:8px;overflow:hidden}
.dsb .shots{display:grid;gap:4px}
.dsb .shots.c1 .shot{aspect-ratio:16/9}.dsb .shots.c2{grid-template-columns:1fr 1fr}.dsb .shots.c2 .shot{aspect-ratio:4/3}.dsb .shots.c3{grid-template-columns:1fr 1fr 1fr}.dsb .shots.c3 .shot{aspect-ratio:1}
.dsb .shot{min-width:0;min-height:0;overflow:hidden}
.dsb .gallery.three{display:grid;grid-template-columns:2fr 1fr;grid-template-rows:135px 135px}.dsb .gallery.three .shot:first-child{grid-row:span 2}
.dsb .hidden-media{position:relative;overflow:hidden;width:100%;height:100%;border-radius:8px}.dsb .hidden-media>:first-child{filter:blur(28px)}
.dsb .spoiler-tag{position:absolute;left:50%;top:50%;translate:-50% -50%;background:#000a;color:#fff;border-radius:99px;padding:5px 10px;font-size:12px;font-weight:700}
.dsb .file{display:flex;align-items:center;gap:10px;background:#252429;border:1px solid #38373c;border-radius:8px;padding:12px}
.dsb .separator{height:0}.dsb .separator.line{border-top:1px solid #3e3d44}.dsb .separator.large{margin:8px 0}
.dsb .collapsibles{display:flex;flex-direction:column;gap:6px}
.dsb .collapsible{border:1px solid #38373c;border-radius:8px}
.dsb .collapsible>summary{display:flex;align-items:center;gap:8px;padding:8px 10px;list-style:none}
.dsb .collapsible>summary>span{min-width:0;flex:1}.dsb .collapsible>summary b,.dsb .collapsible>summary small{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsb .collapsible:not([open])>summary .chevron{rotate:-90deg}
.dsb .collapsible-body{display:flex;flex-direction:column;gap:8px;padding:2px 10px 10px}
.dsb .unsupported{border:1px dashed #d9a35b;color:#d9a35b;border-radius:8px;padding:8px 10px;font-size:13px}

.dsb.modal{background:#252429;border:1px solid #38373c;border-radius:12px;padding:24px;display:flex;flex-direction:column;gap:24px}
.dsb .modal-title{display:flex;align-items:center;gap:12px;font-size:22px}.dsb .modal-title .avatar{width:24px;height:24px}.dsb .modal-title b{flex:1;min-width:0;font-weight:700}
.dsb .icon.close{width:22px;height:22px;color:#b5b4bb}
.dsb .warning{display:flex;gap:10px;background:#302c21;border:1px solid #5a523d;border-radius:8px;padding:12px;font-size:14px}
.dsb .field label{display:block;font-weight:600;color:#fbfbfb;margin-bottom:8px}
.dsb .field.checkbox{display:flex;gap:10px}.dsb .field.checkbox label{margin:0}
.dsb .required{color:#fa777c;margin-left:4px}
.dsb .description{font-size:13px;color:#949398;margin:-6px 0 8px}
.dsb .input{display:flex;align-items:center;gap:8px;min-height:40px;padding:8px 12px;border-radius:8px;border:1px solid #39383d;background:#201f24;font-size:15px;white-space:pre-wrap}
.dsb .input.long{min-height:96px;align-items:flex-start}
.dsb .input.upload{flex-direction:column;justify-content:center;border-style:dashed;min-height:96px;color:#949398}
.dsb .swatch{width:20px;height:20px;border-radius:4px;border:1px solid #fff3}
.dsb .choices{display:flex;flex-direction:column;gap:10px}
.dsb .choice{display:flex;align-items:flex-start;gap:10px}
.dsb .choice i{width:20px;height:20px;flex:none;border:2px solid #84838b}
.dsb .choice i.radio{border-radius:50%}.dsb .choice i.radio.on{border:6px solid #5865f2;background:#fff}
.dsb .choice i.check{border-radius:5px}.dsb .choice i.check.on{border-color:#5865f2;background:#5865f2;position:relative}
.dsb .choice i.check.on::after{content:"";position:absolute;left:5px;top:1px;width:5px;height:10px;border:solid #fff;border-width:0 2px 2px 0;rotate:45deg}
.dsb .modal-footer{display:flex;gap:8px}.dsb .modal-footer .btn{flex:1;height:40px;font-size:15px}
`;

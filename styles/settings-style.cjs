// Styles for the verifier settings panel.
module.exports=".rv-settings{color-scheme:dark;font:14px/1.45 \"Segoe UI\",\"Yu Gothic UI\",sans-serif;background:#282e37;color:#edf2f5;--border:#46535f;--muted:#b5c0ca;--teal:#64bdb1;--avatarH:72px;--avatarW:133px;}\n.rv-settings *{box-sizing:border-box}\n.rv-settings{margin:0;background:#282e37}\n.rv-settings header{padding:15px 20px;background:#20262e;border-bottom:1px solid var(--border);display:flex;align-items:center;gap:16px;flex-wrap:wrap}\n.rv-settings .rv-edit{margin-left:auto;background:#355a60;border-color:#69a99d;color:#e5fffa;min-width:62px}\n.rv-settings .tabs{display:flex;gap:5px;width:100%;align-items:center}.rv-settings .tabs button{max-width:100%;white-space:normal;overflow-wrap:anywhere}\n.rv-settings .active{background:#355a60;color:#e5fffa;border-color:#69a99d}\n.rv-settings .preview-note{margin-left:auto;color:#b5c0ca;font-size:12px}\n.rv-settings main{padding:18px;max-width:1300px;margin:auto}\n.rv-settings button,.rv-settings input,.rv-settings select{font:inherit}\n.rv-settings button{border:1px solid #52616e;background:#333d48;color:#edf2f5;padding:7px 11px;border-radius:5px}\n.rv-settings button:hover{background:#43525e}\n.rv-settings button:focus-visible,.rv-settings input:focus-visible,.rv-settings summary:focus-visible{outline:2px solid #7bd6c8;outline-offset:2px}\n.rv-settings button:disabled{opacity:.5}\n.rv-settings input[type=checkbox]{accent-color:#4d9b91;width:16px;height:16px;vertical-align:middle}\n.rv-settings input[type=search],.rv-settings input[type=number],.rv-settings select{border:1px solid #56636e;background:#232b34;color:#f0f5f7;padding:7px 9px;border-radius:5px}\n.rv-settings .toolbar{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:12px;position:relative}\n.rv-settings .toolbar input[type=search]{flex:1;min-width:150px;max-width:400px}\n.rv-settings .toolbar label{display:flex;align-items:center;gap:5px}\n.rv-settings .filter-wrap{position:static}\n.rv-settings .popup{position:absolute;left:0;right:0;top:calc(100% + 6px);width:100%;z-index:20;background:#303943;border:1px solid #64717f;border-radius:7px;box-shadow:0 10px 28px #0009;padding:15px}\n.rv-settings .popup h2{font-size:15px;margin:0 0 10px}\n.rv-settings .chips{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:11px}\n.rv-settings .chips button{padding:6px 11px;font-size:13px;background:#252d36;min-height:34px}\n.rv-settings .chips button[aria-pressed=true]{background:#3477be;border-color:#7cb2ed;color:#fff}\n.rv-settings .chips button.partial{background:#254965;border-color:#7cb2ed}\n.rv-settings .equip-category{display:inline-flex;align-items:center;gap:6px}\n.rv-settings .equip-category img{width:22px;height:22px;object-fit:contain}\n.rv-settings .gear-image{flex:0 0 var(--avatarW);width:var(--avatarW);min-height:var(--avatarH);display:grid;place-items:center}\n.rv-settings .gear-image img{width:34px;height:34px;object-fit:contain}\n.rv-settings .gear-quantity{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:0 0 9px}\n.rv-settings .gear-quantity label{display:flex;align-items:center;gap:7px}\n.rv-settings .gear-quantity input[type=number]{width:65px}\n.rv-settings .gear-quantity{align-items:flex-start;gap:12px 24px}\n.rv-settings .gear-quantity>label{flex:none;padding:6px 0;white-space:nowrap}\n.rv-settings .ship-quantity>label{white-space:normal;max-width:245px}\n.rv-settings .special-options{display:grid;background:#222b33;border-bottom:1px solid #43505b;padding:0 0 0 18px}\n.rv-settings .special-options .option-row{border-left:2px solid #50606d;padding-left:15px}\n.rv-settings .special-options .option-row:last-child{border-bottom:0}\n.rv-settings .special-options.inactive{opacity:.55}\n.rv-settings .gear-acquisition{flex:1 1 300px;min-width:0;padding-left:16px;border-left:1px solid var(--border);font-size:12px;color:#c0cbd4;display:grid;gap:5px}\n.rv-settings .gear-route{line-height:1.5;overflow-wrap:anywhere}\n.rv-settings .gear-route strong{font-weight:600;color:#e0e7ec;margin-right:5px}\n.rv-settings .class-source{display:inline;background:transparent;border:0;border-bottom:1px dashed #a8c4ca;border-radius:0;padding:0 1px;color:#b9d8de;font-size:inherit;line-height:inherit;cursor:help}\n.rv-settings .class-source:hover,.rv-settings .class-source:focus-visible{color:#eaffff;background:#3a555a}\n\n@container rvSettings (max-width:640px){.rv-settings .gear-acquisition{flex:1 1 100%;padding-left:0;padding-top:9px;border-left:0;border-top:1px solid var(--border)}\n}\n.rv-settings .gear-star{color:#81c8e8;font-weight:600}\n.rv-settings .popup hr{border:0;border-top:1px solid #50606d;margin:10px 0}\n.rv-settings .popup-footer{display:flex;justify-content:flex-end;align-items:center;gap:10px}\n.rv-settings .popup-footer button{background:#3d7773}\n.rv-settings .count{font-size:12px;color:var(--muted);margin:0 0 9px}\n.rv-settings .family{margin-bottom:6px;background:#232b33;border:1px solid #46515b;border-radius:6px;overflow:hidden}\n.rv-settings summary{list-style:none;cursor:pointer}\n.rv-settings summary::-webkit-details-marker{display:none}\n.rv-settings .family-head{display:flex;gap:8px;align-items:center;min-height:var(--avatarH);padding:0 10px 0 0}\n.rv-settings .family-head:hover,.rv-settings .form-head:hover{background:#313d46}\n.rv-settings .family.protected{border-color:#58988f}\n.rv-settings .family.protected>.family-head{background:#34504f}\n.rv-settings .image{position:relative;overflow:hidden;align-self:stretch;width:var(--avatarW);min-width:var(--avatarW);height:var(--avatarH);background:transparent;margin-right:-5px}\n.rv-settings .image:not(.empty){-webkit-mask-image:linear-gradient(to right,#000 65%,transparent 100%);mask-image:linear-gradient(to right,#000 65%,transparent 100%)}\n.rv-settings .image img{position:absolute;display:block;max-width:none;top:round(nearest,calc(-3 * var(--avatarH) / 176),1px);height:round(nearest,calc(182 * var(--avatarH) / 176),1px);width:auto;left:round(nearest,calc(-1 * var(--offset) * var(--avatarH)),1px)}\n.rv-settings .image.empty{display:grid;place-items:center;color:#677783;font-size:24px}\n.rv-settings .ship-name{font-size:17px;font-weight:600;display:block}\n.rv-settings .family-names{font-size:13px;color:#c1ccd3;display:block;margin-top:2px}\n.rv-settings .acquisition-guide{display:block;color:#aebbc5;font-size:12px;font-weight:400;margin-top:2px;overflow-wrap:anywhere}\n.rv-settings .form-title .acquisition-guide{flex-basis:100%;white-space:normal}\n.rv-settings .form-title{flex-wrap:wrap}\n.rv-settings .tabs{flex-wrap:wrap}\n.rv-settings button:disabled{cursor:not-allowed}\n.rv-settings .family-namebox{flex:1;min-width:0}\n.rv-settings .status{display:none;color:#a9efe2;font-size:12px;white-space:nowrap}\n.rv-settings .protected>.family-head .status{display:inline}\n.rv-settings .owned{color:#e6edf2;white-space:nowrap;font-weight:550}\n.rv-settings .chevron{display:inline-block;width:11px;height:11px;border-right:2px solid #b9c6d1;border-bottom:2px solid #b9c6d1;transform:rotate(-45deg);margin:0 5px 0 9px}\n.rv-settings details[open]>.family-head .chevron,.rv-settings details[open]>.form-head .chevron{transform:rotate(45deg)}\n.rv-settings .family-body{padding:10px 13px 11px;background:#2b343d;border-top:1px solid #50636c}\n.rv-settings .family-all{display:flex;align-items:center;gap:6px;font-size:13px;margin-bottom:9px}\n.rv-settings .form{border:1px solid #4b5865;border-radius:4px;margin-bottom:5px;background:#232c34}\n.rv-settings .form-head{display:grid;grid-template-columns:minmax(115px,1fr) auto auto auto;align-items:center;gap:10px;min-height:44px;padding:6px 8px}\n.rv-settings .form-title{display:flex;align-items:center;gap:7px;min-width:0}\n.rv-settings .form-title small{color:#acbac6;font-size:12px;white-space:nowrap}\n.rv-settings .form-head label{display:flex;align-items:center;gap:5px;font-size:12px;white-space:nowrap}\n.rv-settings .form-head input[type=number]{width:56px;padding:4px}\n.rv-settings .form.unowned{opacity:.57}\n.rv-settings .form.unowned .form-head{cursor:default}\n.rv-settings .copies{padding:3px 12px 8px 35px;border-top:1px solid #465560}\n.rv-settings .copy{display:flex;align-items:center;gap:12px;padding:6px 1px;border-bottom:1px solid #3c4751}\n.rv-settings .copy:last-child{border-bottom:0}\n.rv-settings .copy small{color:#bac5ce}\n.rv-settings .copy span:first-of-type{min-width:66px}\n.rv-settings .empty-state{padding:25px;border:1px dashed var(--border);border-radius:5px;color:var(--muted);text-align:center}\n.rv-settings .savebar{display:flex;justify-content:flex-end;align-items:center;gap:12px;margin-top:12px}\n.rv-settings .savebar{position:sticky;bottom:0;padding:10px 0;background:#282e37f5;border-top:1px solid var(--border);z-index:10}\n.rv-settings .savebar output{font-size:12px;color:#a7c6bf}\n.rv-settings .savebar button{background:#39776f;border-color:#66a69d}\n.rv-settings .general{display:grid;gap:14px}\n.rv-settings .general h1{font-size:19px;margin:0 0 3px}\n.rv-settings .general-intro{color:var(--muted);margin:0;font-size:13px}\n.rv-settings .option-group{border:1px solid var(--border);border-radius:6px;background:#242d36;overflow:hidden}\n.rv-settings .option-group h2{font-size:14px;font-weight:600;color:#d8e5eb;margin:0;padding:10px 13px;background:#303c45;border-bottom:1px solid var(--border)}\n.rv-settings .option-row{display:flex;align-items:center;justify-content:space-between;gap:14px;padding:10px 13px;border-bottom:1px solid #43505b}\n.rv-settings .option-row:last-child{border-bottom:0}\n.rv-settings .option-copy{min-width:0;flex:1}\n.rv-settings .option-copy strong{font-size:14px;font-weight:600;display:block}\n.rv-settings .option-copy small{font-size:12px;color:#b9c5cf;display:block;margin-top:2px}\n.rv-settings .warning-control{flex:none;display:flex;align-items:center;gap:8px}\n.rv-settings .warning-control input[type=number]{width:62px;padding:5px 6px}\n.rv-settings .switch{position:relative;display:inline-flex;align-items:center;flex:0 0 auto;cursor:pointer}\n.rv-settings .switch input[type=checkbox]{appearance:none;-webkit-appearance:none;width:35px;height:19px;border:1px solid #74818d;border-radius:12px;margin:0;position:relative;background:#434f5c;cursor:pointer}\n.rv-settings .switch input[type=checkbox]::after{content:\"\";position:absolute;top:2px;left:2px;width:13px;height:13px;border-radius:50%;background:#dbe3e9;transition:left .12s ease}\n.rv-settings .switch input[type=checkbox]:checked{background:#397e73;border-color:#78bdb0}\n.rv-settings .switch input[type=checkbox]:checked::after{left:18px;background:white}\n.rv-settings .protection-list{display:grid;gap:10px}\n.rv-settings .protection-list h1{font-size:19px;margin:0 0 3px}\n.rv-settings .protect-controls{display:flex;flex-wrap:wrap;align-items:center;gap:12px;position:relative}\n.rv-settings .protect-controls input[type=search]{min-width:160px;flex:1;max-width:410px}\n.rv-settings .protect-controls label{display:flex;align-items:center;gap:5px}\n.rv-settings .protect-entry{display:flex;align-items:center;gap:10px;padding:9px 12px;background:#252e36;border-bottom:1px solid #424f5b;cursor:pointer}\n.rv-settings .protect-entry:last-child{border-bottom:0}\n.rv-settings .protect-entry:hover{background:#34424b}\n.rv-settings .protect-entry:has(input:checked){background:#2d3f40}\n.rv-settings .protect-entry .protect-name{flex:1;min-width:0}\n.rv-settings .protect-entry strong{font-weight:550;display:block}\n.rv-settings .protect-entry .protect-reason{display:block;color:#aebbc5;font-size:12px;font-weight:400;margin-top:2px}\n.rv-settings .protect-icon{width:24px;height:24px;object-fit:contain;flex:none}\n.rv-settings .protect-entry small{color:#a7c7bf;white-space:nowrap;font-size:12px}\n.rv-settings .protect-entry:not(:has(input:checked)) small{color:#b3bdc6}\n.rv-settings .protect-rows{border:1px solid var(--border);border-radius:6px;overflow:hidden}\n.rv-settings .protect-counter{font-size:13px;color:var(--muted)}\n.rv-settings dialog{border:1px solid #616b74;border-radius:9px;background:#28323b;color:#f2f5f8;max-width:calc(100% - 30px);width:390px;padding:20px}\n.rv-settings dialog::backdrop{background:#101923a6;backdrop-filter:blur(4px)}\n.rv-settings dialog h2{color:#ffce80;font-size:19px;margin:0 0 9px}\n.rv-settings dialog p{color:#dbe5ed;font-size:14px;margin:0 0 17px}\n.rv-settings .dialog-actions{display:flex;justify-content:flex-end;gap:8px}\n.rv-settings .dialog-actions .safe{background:#3978bb;border-color:#80ace0}\n@container rvSettings (max-width:500px){.rv-settings .option-row{gap:8px;padding:10px}\n.rv-settings .warning-control{gap:5px;flex-wrap:wrap;justify-content:flex-end}\n.rv-settings .option-copy small{font-size:11px}\n}\n@container rvSettings (max-width:750px){.rv-settings main{padding:10px}\n.rv-settings header{padding:12px}\n.rv-settings .preview-note{margin-left:0}\n.rv-settings .form-head{grid-template-columns:1fr auto;gap:6px}\n.rv-settings .form-head label{margin-left:4px}\n.rv-settings .family-names{font-size:12px}\n.rv-settings .status{display:none!important}\n.rv-settings .family-head{gap:8px}\n}\n@container rvSettings (max-width:500px){.rv-settings{--avatarH:60px;--avatarW:111px;}\n\n.rv-settings .ship-name{font-size:15px}\n.rv-settings .family-head{gap:6px}\n.rv-settings .family-names{font-size:11px}\n.rv-settings .owned{font-size:12px}\n.rv-settings .chevron{margin-left:1px}\n.rv-settings .form-head{grid-template-columns:1fr auto}\n.rv-settings .form-title{flex-wrap:wrap}\n}\n.rv-settings [hidden]{display:none!important}\n\n.rv-settings-shell{container:rvSettings / inline-size;min-width:0;max-width:100%;width:100%}\n.rv-settings{padding:0;margin:0;border:0;min-width:0;min-inline-size:0;width:100%;display:block}\n.rv-settings header{position:static;top:auto}\n.rv-settings main{display:block;overflow:visible;min-width:0}\n.rv-settings button.family-head{border:0;background:transparent;border-radius:0;text-align:left;width:100%;color:inherit;font:inherit}\n.rv-settings button.family-head:hover{background:#313d46}\n.rv-settings .family.protected>button.family-head{background:#34504f}\n.rv-settings .family.open>.family-head .chevron{transform:rotate(45deg)}\n\n.rv-settings .gear-image img{width:34px;height:34px;object-fit:contain}\n.rv-settings .gear-image.empty{color:#677783;font-size:24px}\n.rv-settings .switch input:disabled{cursor:not-allowed;opacity:.65}\n.rv-settings .protect-entry input:disabled,.rv-settings input:disabled{cursor:not-allowed}.rv-settings .protect-entry:has(input:disabled),.rv-settings .remodel-source:has(input:disabled){cursor:default}\n.rv-settings .savebar{bottom:0}\n.rv-settings .rv-pagebar{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:9px}\n.rv-settings .rv-fixed{font-size:11px;color:var(--muted)}\n.rv-settings .rv-form-title{min-width:0;overflow-wrap:anywhere}\n.rv-settings .rv-gear-controls{display:flex;gap:8px;align-items:center;flex-wrap:wrap}\n.rv-settings .rv-warning-note{color:var(--muted);font-size:12px}\n@container rvSettings (max-width:500px){.rv-settings{--avatarH:60px;--avatarW:111px;}.rv-settings .option-row{align-items:flex-start}.rv-settings .family-head{padding-right:6px}.rv-settings .owned{white-space:normal;text-align:right}.rv-settings .form-head{display:flex;flex-wrap:wrap}.rv-settings .form-title{flex-basis:100%}.rv-settings .gear-quantity>label{white-space:normal}.rv-settings .tabs button{padding:6px 8px}.rv-settings .gear-image{width:90px;flex-basis:90px}}\n\n.rv-settings{container:rvSettings / inline-size}\n@container rvSettings (max-width:500px){.rv-settings main{--avatarH:60px;--avatarW:111px;}}\n\n.rv-settings .protect-entry .gear-image{width:24px;flex:0 0 24px;min-height:24px;height:24px;margin:0}.rv-settings .protect-entry .gear-image img{width:24px;height:24px}.rv-settings .protect-entry .gear-image.empty{font-size:16px}.rv-settings .protect-controls{position:relative}.rv-settings .tabs{flex-wrap:wrap}.rv-settings .warning-control label:not(.switch){display:flex;align-items:center;gap:6px}.rv-settings .gear-quantity>label{display:flex;align-items:center;gap:7px}.rv-settings .savebar{background:#282e37}.rv-settings .option-copy{min-width:0}\n.rv-settings .gear-improvement .form-head{display:grid;grid-template-columns:minmax(0,1fr) auto}.rv-settings .gear-improvement .form-title{flex-basis:auto}.rv-settings .family-head .family-namebox{min-width:0;overflow-wrap:anywhere}";

module.exports += "\n\n".replace(/$/,"\n.rv-settings.rv-off{opacity:.6}\n");

module.exports += '\n.rv-settings .option-row.option-unavailable{opacity:.5}.rv-settings .option-unavailable input:disabled{cursor:not-allowed}';

// Keep exactly one bounded settings viewport in both Poi host modes.
module.exports += "\n.rv-panel-root{box-sizing:border-box;display:flex;flex:1 1 0;flex-direction:column;height:100%;width:100%;min-height:0;min-width:0;overflow:hidden}\n.rv-panel-root>.rv-verifier-switch,.rv-panel-root>p{flex:0 0 auto}\n.rv-panel-root>details{flex:0 1 auto;max-height:min(30%,140px);min-height:0;overflow:auto}\n.rv-panel-root>.rv-settings{position:relative;box-sizing:border-box;flex:1 1 0;height:0;min-height:0;min-width:0;overflow:hidden;margin:0;padding:0}\n.rv-panel-root .rv-settings-frame{position:absolute;inset:0;display:flex;flex-direction:column;min-height:0;min-width:0;overflow:hidden}\n.rv-panel-root .rv-settings-frame>header{flex:0 0 auto;min-width:0;max-height:42%;overflow:auto}\n.rv-panel-root .rv-settings-frame>.rv-settings-scroll{box-sizing:border-box;flex:1 1 0;min-height:0;min-width:0;width:100%;max-width:none;margin:0;overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:#71818d #20262e}\n.rv-panel-root .rv-settings-scroll::-webkit-scrollbar{display:block;width:8px;height:8px}\n.rv-panel-root .rv-settings-scroll::-webkit-scrollbar-thumb{background:#71818d;border-radius:5px}\n.rv-panel-root .rv-settings-scroll::-webkit-scrollbar-track{background:#20262e}\n.rv-panel-root .rv-settings-frame>.savebar{position:static;flex:0 0 auto;min-width:0;max-height:35%;overflow:auto;z-index:auto;margin:0;padding:8px 12px;overflow-wrap:anywhere}\n.rv-panel-root .rv-settings-frame>.savebar output{min-width:0}\n";

module.exports += `
/* The type bar is a sibling of the scrolling content and keeps its own focus. */
.rv-settings .rv-type-bar{flex:0 0 auto;display:flex;align-items:center;gap:3px;min-width:0;padding:6px 14px;background:#20262e;border-bottom:1px solid var(--border);flex-wrap:wrap;max-height:35%;overflow-y:auto;overflow-x:hidden;scrollbar-width:thin}
.rv-settings .rv-type-bar button{flex:none;display:grid;place-items:center;min-width:32px;height:32px;padding:2px 4px;background:transparent;color:#d1dde8;border:1px solid transparent;border-radius:3px;font-size:11px;font-weight:600}
.rv-settings .rv-type-bar button:first-child{min-width:40px}
.rv-settings .rv-type-bar button[aria-pressed=true]{border-color:#4985b6;background:#29445d;color:white}
.rv-settings .rv-type-bar button:hover{border-color:#91c6f2;background:#344d62}
.rv-settings .rv-type-bar button:focus-visible{outline:2px solid #b6dcff;outline-offset:-2px}
.rv-settings .rv-type-face{display:grid;place-items:center}
.rv-settings .rv-type-face img{width:22px;height:22px;object-fit:contain}
.rv-settings .rv-type-face img[hidden],.rv-settings .rv-type-face img:not([hidden])+span{display:none}
.rv-settings .rv-list-head{display:grid;gap:4px;margin:0 0 12px}
.rv-settings .rv-list-head h1{margin:0;font:600 19px/1.3 "Segoe UI","Yu Gothic UI",sans-serif}
.rv-settings [data-tab=protection] .rv-list-head{grid-template-columns:minmax(0,1fr) auto;align-items:center;column-gap:8px}
.rv-settings .rv-list-head .general-intro{grid-column:1/-1;margin:0;font-size:13px;line-height:1.45}
.rv-settings .rv-settings-scroll .toolbar{gap:10px;margin:0 0 10px}
.rv-settings .rv-settings-scroll>.count{margin:0 0 10px;font-size:12px}
/* Shared equipment rows. Keep the minimum compact and wrap long names. */
.rv-settings .rv-settings-scroll .protect-rows{border:0;border-radius:0}
.rv-settings .rv-settings-scroll .protect-entry{border:1px solid #46515b;border-radius:6px}
.rv-settings .rv-settings-scroll .protect-entry>input{flex:none;margin:0;width:16px;height:16px}
.rv-settings .rv-settings-scroll:is([data-tab=gear],[data-tab=rewards]) .family,
.rv-settings .rv-settings-scroll .protect-entry{margin:0 0 4px}
.rv-settings .rv-settings-scroll:is([data-tab=gear],[data-tab=rewards]) .family>.family-head,
.rv-settings .rv-settings-scroll .protect-entry{min-height:42px;padding:4px 9px;gap:7px}
.rv-settings .rv-settings-scroll :is(.family-head,.protect-entry) .gear-image{flex:0 0 32px;width:32px;height:26px;min-height:26px;margin:0}
.rv-settings .rv-settings-scroll :is(.family-head,.protect-entry) .gear-image img{width:26px;height:26px}
.rv-settings .rv-settings-scroll :is(.protect-name strong,.family-head:has(.gear-image) .ship-name){font-size:15px;font-weight:600;line-height:1.35;overflow-wrap:anywhere}
.rv-settings .rv-settings-scroll:is([data-tab=gear],[data-tab=rewards]) .family-namebox,
.rv-settings .rv-settings-scroll .protect-name{display:flex;align-items:baseline;flex-wrap:wrap;gap:2px 10px;min-width:0}
.rv-settings .rv-settings-scroll :is(.protect-reason,.family-head:has(.gear-image) .family-names,.family-head:has(.gear-image) .acquisition-guide){font-size:12px;line-height:1.4;margin:0;color:#bccbd7;overflow-wrap:anywhere}
.rv-settings .rv-settings-scroll[data-tab=gear] .family:not(.open) .acquisition-guide{min-width:0;flex:1 1 100px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rv-settings .rv-settings-scroll[data-tab=gear] .family:not(.open) .family-namebox{flex-wrap:nowrap}
.rv-settings .rv-settings-scroll[data-tab=gear] .family:not(.open) .family-namebox>.ship-name{flex:0 0 auto;max-width:65%}
@container rvSettings (max-width:620px){
 .rv-settings .rv-settings-scroll[data-tab=gear] .family:not(.open) .family-namebox{display:grid;grid-template-columns:minmax(0,1fr);align-items:baseline}
 .rv-settings .rv-settings-scroll[data-tab=gear] .family:not(.open) .family-namebox>.ship-name{max-width:none}
}
.rv-settings .rv-settings-scroll[data-tab=gear] .family:not(.open) .acquisition-guide{grid-column:1/-1;line-height:1.2}
.rv-settings .rv-settings-scroll[data-tab=gear] .family-body{padding:7px 10px 8px}
.rv-settings .rv-settings-scroll[data-tab=gear] .gear-quantity{gap:6px 14px;margin:0 0 6px}
.rv-settings .gear-keep{display:flex;flex-direction:column;align-items:flex-start;gap:5px;max-width:100%}
.rv-settings .gear-keep label{padding:0}
.rv-settings .gear-keep input[type=checkbox]{margin:0}
@container rvSettings (max-width:640px){
 .rv-settings .gear-keep{flex-direction:row;align-items:center;flex-wrap:wrap;gap:6px 16px}
}
.rv-settings .rv-settings-scroll[data-tab=gear] .gear-quantity input[type=number]{width:58px;padding:3px 6px}
.rv-settings .rv-settings-scroll[data-tab=gear] .gear-acquisition{gap:2px;flex-basis:465px}
.rv-settings .rv-settings-scroll[data-tab=gear] .gear-improvement{margin-bottom:3px}
.rv-settings .rv-settings-scroll[data-tab=gear] .form-head{min-height:30px;padding:3px 7px}
.rv-settings .rv-settings-scroll[data-tab=gear] .copies{padding:2px 8px 3px}
.rv-settings .rv-settings-scroll[data-tab=gear] .copy{min-height:30px;gap:3px 8px;padding:3px 0;font-size:13px;flex-wrap:wrap;overflow-wrap:anywhere}
.rv-settings .rv-settings-scroll[data-tab=gear] .copy span:first-of-type{min-width:48px}
@container rvSettings (max-width:520px){
 .rv-settings .rv-type-bar{padding:5px 8px}
 .rv-settings .rv-settings-scroll:is([data-tab=gear],[data-tab=rewards]) .family-head,.rv-settings .rv-settings-scroll .protect-entry{flex-wrap:wrap}
 .rv-settings .rv-settings-scroll:is([data-tab=gear],[data-tab=rewards]) .family-namebox,.rv-settings .rv-settings-scroll .protect-entry .protect-name{min-width:105px}
 .rv-settings .rv-settings-scroll .protect-entry small{margin-left:auto}
}
`;

module.exports += `

/* Keep the form controls together, independent of the equipment layout. */
.rv-settings [data-tab=ships] .family-body{container:shipForms / inline-size}
.rv-settings [data-tab=ships] .form-head{display:grid;grid-template-columns:minmax(0,1fr) auto auto 21px;gap:8px;padding:4px 8px;min-height:36px}
.rv-settings [data-tab=ships] .form-head label{margin:0}
.rv-settings [data-tab=ships] .form-head .chevron{margin:0 5px;justify-self:center}
.rv-settings [data-tab=ships] .form-title{flex-wrap:nowrap;gap:6px}
.rv-settings [data-tab=ships] .form-title strong,.rv-settings [data-tab=ships] .form-title .acquisition-guide{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rv-settings [data-tab=ships] .form-title .acquisition-guide{flex:1 1 0;margin:0}
@container shipForms (max-width:465px){
 .rv-settings [data-tab=ships] .form-head{padding-inline:5px;gap:4px}
 .rv-settings [data-tab=ships] .form-head input[type=number]{width:46px}
 .rv-settings [data-tab=ships] .form-head label,.rv-settings [data-tab=ships] .form-title{gap:3px}
}
@container shipForms (max-width:400px){
 .rv-settings [data-tab=ships] .form-head{grid-template-columns:1fr auto 21px}
 .rv-settings [data-tab=ships] .form-title{grid-column:1/-1}
 .rv-settings [data-tab=ships] .form-head label{white-space:normal;min-width:0}
}
.rv-settings .remodel-body{display:grid;gap:6px;padding:7px 10px 8px}
.rv-settings .remodel-floor,.rv-settings .remodel-source-head{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px}
.rv-settings .remodel-floor label,.rv-settings .remodel-source-head label{display:inline-flex;align-items:center;gap:6px}
.rv-settings .remodel-floor input[type=number]{width:58px;padding:3px 6px}
.rv-settings .remodel-floor small,.rv-settings .remodel-note,.rv-settings .remodel-source small{color:var(--muted);font-size:12px}
.rv-settings .remodel-sources{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,265px),1fr));gap:2px 8px}
.rv-settings .remodel-source{display:flex;align-items:center;min-width:0;min-height:30px;gap:6px;padding:3px 6px;border-radius:3px;background:#252c35;font-size:13px}
.rv-settings .remodel-source input{flex:none;margin:0}
.rv-settings .remodel-source .image{--avatarH:22px;flex:0 0 41px;width:41px;min-width:0;align-self:center;height:var(--avatarH);min-height:0;margin:0}
.rv-settings .remodel-source .image.empty{display:none}
.rv-settings .remodel-source strong{flex:1;min-width:0;overflow-wrap:anywhere}
.rv-settings .remodel-source small{flex:none;white-space:nowrap}
.rv-settings .remodel-source:focus-within{outline:1px solid #91c6f2}
`;

module.exports += `
.rv-settings .class-tooltip{
 position:fixed;inset:auto;margin:0;pointer-events:none;width:360px;
 max-width:calc(100vw - 16px);max-height:calc(100vh - 16px);padding:9px 10px 11px;
 background:#323c4c;color:#e0e6ef;border:1px solid #596f87;border-radius:6px;
 box-shadow:0 4px 14px #0006;font:13px/1.5 "Segoe UI","Yu Gothic UI",sans-serif;
 overflow-wrap:anywhere;text-align:left
}
.rv-settings .class-tooltip:has(>span:only-child){width:max-content;padding:4px 8px;line-height:1.4;border-radius:4px}
.rv-settings .class-tooltip strong{display:flex;align-items:center;gap:7px;padding-bottom:7px;margin-bottom:7px;border-bottom:1px solid #4a5565;font-size:14px}
.rv-settings .class-tooltip img{width:20px;height:20px;object-fit:contain;flex:none}
.rv-settings .class-tooltip b,.rv-settings .class-tooltip span{display:block}
.rv-settings .class-tooltip span{color:#63c2f3}
`;

module.exports += `

.rv-settings .rv-formation{padding:12px}
.rv-settings .rv-formation p{font-size:12px;color:var(--muted);margin:10px 0 0;line-height:1.5}
.rv-settings .rv-map-controls{display:flex;align-items:end;flex-wrap:wrap;gap:8px 14px}
.rv-settings .rv-map-controls label{display:grid;gap:4px;flex:1 0 74px;font-weight:600}
.rv-settings .rv-choices{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}
.rv-settings .rv-choices button.rv-choice{min-height:30px;padding:4px 10px;font:inherit;font-size:13px;line-height:1.3;background:#303943;color:#e1edf4;border:1px solid #61717d;border-radius:4px;cursor:pointer}
.rv-settings .rv-choices button.rv-choice[aria-pressed=true]{background:#2067a5;border-color:#85bdf0;color:white}
.rv-settings .rv-choices button.rv-choice::before{content:'✓ ';font-weight:700;visibility:hidden}
.rv-settings .rv-choices button.rv-choice[aria-pressed=true]::before{visibility:visible}
.rv-settings .rv-choices button.rv-choice:hover:not(:disabled){border-color:#b6dcff}
.rv-settings .rv-choices button.rv-choice:focus-visible{outline:2px solid #b6dcff;outline-offset:1px}
.rv-settings .rv-choices button.rv-choice:disabled{cursor:default;opacity:.6}
.rv-settings .rv-map-controls select{min-width:0;background:#303943;color:inherit;border:1px solid #61717d;border-radius:4px;padding:5px;font:inherit;font-weight:400}
.rv-settings .rv-chart{position:relative;margin:14px auto 10px;aspect-ratio:5/3;max-width:720px;border-radius:7px;background:#202e3a;container-type:inline-size}
.rv-settings .rv-chart .rv-terrain{position:absolute;inset:0;width:100%;height:100%;border-radius:7px;object-fit:contain;pointer-events:none}
.rv-settings .rv-chart svg{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
.rv-settings .rv-chart :is(button.rv-node,span){position:absolute;transform:translate(-50%,-50%);border-radius:50%;padding:0;display:grid;place-items:center;line-height:1;font-size:clamp(10px,3cqw,15px);min-width:0;min-height:0}
.rv-settings .rv-chart button.rv-node{width:clamp(16px,4.2cqw,30px);aspect-ratio:1;height:auto;background:#30465a;color:#f4f9ff;border:1px solid #92abc2;font-weight:700}
.rv-settings .rv-chart span.rv-transit{width:clamp(14px,3.7cqw,28px);aspect-ratio:1;color:#adbdca;background:#202e3a}
.rv-settings .rv-chart span.rv-origin{border-radius:4px;color:#d2e4ef;background:#354d60;padding:3px}
.rv-settings .rv-chart button.rv-node.assigned{background:#14675f;border-color:#64dbcd}
.rv-settings .rv-chart button.rv-node[aria-pressed=true]{background:#2771b9;color:white;border:2px solid white}
.rv-settings .rv-chart button.rv-node:is(:hover,:focus-visible){outline:2px solid #acdfff;outline-offset:2px}
.rv-settings .rv-legend{display:flex;flex-wrap:wrap;justify-content:center;gap:5px 14px;font-size:12px}
.rv-settings .rv-legend span::before{content:'';background:#30465a;border:1px solid #92abc2;border-radius:50%;display:inline-block;width:9px;height:9px;margin-right:5px}
.rv-settings .rv-legend span:first-child::before{background:#2771b9;border-color:white}
.rv-settings .rv-legend span:nth-child(2)::before{background:#14675f;border-color:#64dbcd}

.rv-settings .rv-native-chart{width:100%;max-width:none;aspect-ratio:1085/593;overflow:hidden;position:relative;margin:12px 0 8px;border-radius:0;background:#183751;container-type:inline-size}
.rv-settings .rv-native-chart .rv-terrain{position:absolute;inset:auto;left:-5.714285714286%;top:-9.274873524452%;width:110.599078341014%;height:121.41652613828%;max-width:none;border-radius:0;object-fit:fill;visibility:visible;pointer-events:none}
.rv-settings .rv-native-chart svg{position:absolute;width:100%;height:100%;inset:0;pointer-events:none}
.rv-settings .rv-native-chart .rv-label-leaders line{stroke:#faf0b4;stroke-width:1.5;stroke-linecap:round;opacity:.96}
.rv-settings .rv-native-chart :is(button.rv-node,span.rv-origin,span.rv-transit){position:absolute;transform:translate(-50%,-50%);width:clamp(18px,4.2cqw,30px);height:auto;aspect-ratio:1;background:transparent!important;border:0!important;padding:0;font-size:0;color:transparent;overflow:visible;box-shadow:none;z-index:2;display:block}
.rv-settings .rv-native-chart [data-icon=boss]{width:clamp(22px,5.1cqw,37px)}
.rv-settings .rv-native-chart [data-icon=start]{width:7.5cqw}
.rv-settings .rv-native-chart [data-icon=airraid],.rv-settings .rv-native-chart [data-icon=airbattle]{width:6.4cqw}
.rv-settings .rv-native-chart .mock-node-art{position:absolute;width:2.9cqw;min-width:12px;height:auto;max-width:none;left:50%;top:50%;transform:translate(-50%,-50%);pointer-events:none;filter:drop-shadow(0 1px 1px #0007)}
.rv-settings .rv-native-chart [data-icon=boss] .mock-node-art{width:4.88cqw;min-width:18px}
.rv-settings .rv-native-chart [data-icon=start] .mock-node-art{width:7.5cqw;min-width:24px}
.rv-settings .rv-native-chart [data-icon=airraid] .mock-node-art,.rv-settings .rv-native-chart [data-icon=airbattle] .mock-node-art{width:6.4cqw;min-width:20px}
.rv-settings .rv-native-chart button.rv-node[aria-pressed=true]{outline:none;z-index:4}
.rv-settings .rv-native-chart button.rv-node:is(:hover,:focus-visible){outline:none;z-index:5}
.rv-settings .rv-native-chart .mock-asw{position:absolute;left:calc(100% + 2px);top:50%;transform:translateY(-50%);width:4.5cqw;min-width:15px;max-width:34px;height:auto;pointer-events:none}
.rv-settings .rv-native-chart .mock-node-label{position:absolute;top:calc(50% + var(--label-y,0px));left:calc(50% + var(--label-x,0px));transform:translate(-50%,-50%);display:block;min-width:1.45em;width:max-content;font:750 clamp(12px,2.0cqw,18px)/1.15 'Segoe UI',sans-serif;color:#fff;background:#12273dec;padding:2px 4px;border-radius:4px;text-align:center;text-shadow:none;box-shadow:0 1px 2px #0006;white-space:nowrap;pointer-events:none}
.rv-settings .rv-native-chart button.rv-node :is(.mock-node-label,.mock-node-art){pointer-events:auto}
.rv-settings .rv-native-chart button.rv-node[aria-pressed=true] .mock-node-label{background:#f6f8fb;color:#15263d;font-weight:800}
.rv-settings .rv-native-chart button.rv-node:focus-visible .mock-node-label{outline:2px solid #ffef9d;outline-offset:1px}
.rv-native-legend{display:flex;flex-wrap:wrap;gap:10px;font-size:12px}
.rv-native-legend b{background:#15263d;color:white;border-radius:3px;padding:2px 5px}
.rv-native-legend span:first-child b{background:#f6f8fb;color:#15263d}
.rv-settings .rv-policy-content{border:0;min-width:0;padding:0;margin:0}
.rv-settings .rv-policy-off{opacity:.6}
.rv-settings .rv-policy-content>.count{margin:0 0 10px;font-size:12px}
`

module.exports += "\n/* Base the layout on the space available to the panel. */\n.rv-panel-root {\n  container: rvPanel / size;\n  overflow-y: auto;\n  overscroll-behavior: contain;\n}\n.rv-panel-root .rv-verifier-switch .rv-verifier-label,\n.rv-settings .option-copy, .rv-settings .rv-pagebar,\n.rv-settings .rv-list-head, .rv-settings .rv-settings-scroll .toolbar {\n  min-width: 0;\n  overflow-wrap: anywhere;\n}\n.rv-settings .rv-pagebar { flex-wrap: wrap; }\n.rv-settings .rv-settings-scroll .toolbar input[type=search],\n.rv-settings .protect-controls input[type=search] {\n  min-width: min(150px, 100%);\n  max-width: min(400px, 100%);\n}\n.rv-settings .rv-settings-scroll .popup { box-sizing: border-box; max-width: 100%; }\n/* When the controls would crowd out the list, the panel becomes one scrollport. */\n@container rvPanel (max-height: 360px),\n           rvPanel (max-width: 650px) and (max-height: 425px),\n           rvPanel (max-width: 460px) and (max-height: 490px),\n           rvPanel (max-width: 330px) and (max-height: 565px) {\n  .rv-panel-root > .rv-settings {\n    flex: 0 0 auto;\n    height: auto;\n    overflow: visible;\n  }\n  .rv-panel-root .rv-settings-frame {\n    position: static;\n    overflow: visible;\n  }\n  .rv-panel-root .rv-settings-frame > :is(header, .rv-type-bar, .rv-settings-scroll, .savebar) {\n    flex: 0 0 auto;\n    height: auto;\n    max-height: none;\n    overflow: visible;\n    margin: 0;\n  }\n}\n/* Keep the number, its label and the toggle together without squeezing the copy. */\n@container rvSettings (max-width: 460px) {\n  .rv-settings .option-row:has(input[type=number]) {\n    flex-direction: column;\n    align-items: stretch;\n  }\n  .rv-settings .option-row .warning-control:has(input[type=number]) {\n    justify-content: space-between;\n    flex-wrap: wrap;\n    gap: 6px;\n  }\n  .rv-settings .warning-control label:not(.switch) {\n    min-width: 0;\n    max-width: 100%;\n    overflow-wrap: anywhere;\n    flex-wrap: wrap;\n  }\n  .rv-settings .warning-control input[type=number] { flex: none; }\n  .rv-settings .rv-settings-scroll .toolbar input[type=search] { flex-basis: 100%; }\n}\n@container rvSettings (max-width: 380px) {\n  .rv-settings [data-tab=ships] button.family-head {\n    display: grid;\n    grid-template-columns: auto minmax(0, 1fr) auto;\n    gap: 3px 7px;\n    padding: 6px;\n  }\n  .rv-settings [data-tab=ships] button.family-head > .image {\n    grid-area: 1 / 1 / 3 / 2;\n    align-self: center;\n    margin: 0;\n  }\n  .rv-settings [data-tab=ships] button.family-head > .family-namebox {\n    grid-area: 1 / 2;\n    text-align: left;\n    overflow-wrap: anywhere;\n  }\n  .rv-settings [data-tab=ships] button.family-head > .owned {\n    grid-area: 2 / 2;\n    text-align: left;\n    overflow-wrap: anywhere;\n  }\n  .rv-settings [data-tab=ships] button.family-head > .chevron {\n    grid-area: 1 / 3 / 3 / 4;\n  }\n}\n@container rvSettings (max-width: 310px) {\n  .rv-settings [data-tab=ships] button.family-head {\n    grid-template-columns: minmax(0, 1fr) auto;\n  }\n  .rv-settings [data-tab=ships] button.family-head > .image {\n    grid-area: 1 / 1;\n    justify-self: start;\n  }\n  .rv-settings [data-tab=ships] button.family-head > .family-namebox { grid-area: 2 / 1 / 3 / 3; }\n  .rv-settings [data-tab=ships] button.family-head > .owned { grid-area: 3 / 1 / 4 / 3; }\n  .rv-settings [data-tab=ships] button.family-head > .chevron { grid-area: 1 / 2; }\n}\n\n";

module.exports += `
.rv-switches{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;flex:0 0 auto;padding:5px 8px}
.rv-switches .rv-verifier-switch{min-width:0}
.rv-switches .rv-verifier-label{line-height:1.35}
.rv-switches .rv-verifier-label strong{flex:none;max-width:100%}
@container rvPanel (min-width:561px){
  .rv-switches .rv-verifier-label{flex-direction:column;align-items:flex-start}
}
.rv-panel-root .rv-settings-frame>header{padding:4px 8px}
.rv-panel-root .rv-settings .tabs button{padding:4px 8px;min-height:30px}
.rv-settings .rv-masking-intro{margin:0 0 8px;font-size:13px;color:var(--muted)}
.rv-native-legend{align-items:center}
.rv-native-legend .rv-asw-key{display:inline-flex;align-items:center;gap:5px}
.rv-native-legend .rv-asw-key img{display:block;flex:none}
@container rvPanel (max-width:560px){
  .rv-switches{grid-template-columns:minmax(0,1fr);gap:4px;padding:4px 6px}
}
`

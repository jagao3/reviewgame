// MONSTER FORGE! 旧版（Ver.1 / Ver.2）用・自分のゲームのバックアップを保存するだけのコード。
// 自分のゲームのページでのみ実行する。接続キーを外部へ送信しない。
(async()=>{
 const token=localStorage.getItem('mf-token');
 if(!token||!/^[0-9a-f]{64}$/.test(token)){alert('このブラウザに接続キーがありません。以前使用したブラウザで開いてください。');return;}
 const cached=localStorage.getItem('mf-backup-'+token);
 let current=null;
 try{
 const r=await fetch('/api/state',{headers:{Authorization:'Bearer '+token},cache:'no-store'});
 if(r.ok)current=await r.json();
 }catch{}
 const backup=current?.backup||(!current?cached:null)||null;
 const date=new Date().toISOString();
 let data;
 if(backup){data={format:'monster-forge-transfer-v1',gameVersion:current?.version||'legacy',token,backup,exportedAt:date};}
 else if(current?.user){data={format:'monster-forge-legacy-v1',gameVersion:current.version||'legacy',token,user:current.user,exportedAt:date};}
 else{data={format:'monster-forge-transfer-v1',gameVersion:'legacy',token,backup:null,exportedAt:date};}
 const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'})),a=document.createElement('a');
 a.href=url;a.download=(data.format==='monster-forge-legacy-v1'?'monster-forge-legacy-unsigned':'monster-forge-save')+'-'+date.slice(0,10)+'.json';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);
 alert(backup?'署名付き引き継ぎファイルを保存しました。':current?.user?'旧版データを保存しました。SAVE_SECRETが未設定だったため、管理者用署名ツールで署名が必要です。':'接続キーのみ保存しました。サーバーのデータが消失している場合は復元できません。');
})();

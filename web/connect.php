<?php
// Short-lived, sealed WebRTC setup packets only. No accounts or chat history.
header('Content-Type: application/json');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
function failRequest($status) {
    http_response_code($status);
    exit('{}');
}
if ($_SERVER['REQUEST_METHOD'] !== 'POST' ||
    ($_SERVER['CONTENT_TYPE'] ?? '') !== 'application/json') failRequest(405);
$raw = file_get_contents('php://input', false, null, 0, 40001);
if (strlen($raw)>40000) failRequest(413);
$r = json_decode($raw, true, 10);
$key = $r['key'] ?? '';
$action = $r['action'] ?? '';
$sid = $r['sid'] ?? '';
if (!is_string($key) || !preg_match('/^[a-zA-Z0-9_-]{43}$/D',$key) ||
    !in_array($action,['offer','answer','poll','read'],true) ||
    ($action!=='poll' && (!is_string($sid) || !preg_match('/^[a-zA-Z0-9_-]{24}$/D',$sid)))) failRequest(400);
$now = time();
$packet = $r['packet'] ?? [];
if ($action==='offer'||$action==='answer') {
    $data=$packet['data']??[];
    if (($data['network']??null)!==$key || ($data['room']??null)!==$sid ||
        ($data['kind']??null)!=='web-'.$action ||
        !is_string($data['body']??null) || !is_string($packet['sig']??null) ||
        strlen($packet['sig'])!==86 || strlen($data['body'])>36000) failRequest(400);
}
if ($action==='offer'||$action==='answer') {
    $author=$data['author']??null;
    if (!is_string($author)||!preg_match('/^[a-zA-Z0-9_-]{43}$/D',$author)||
        ($action==='answer' && $author!==$key)||
        !preg_match('/^[a-zA-Z0-9_-]{86}$/D',$packet['sig'])) failRequest(400);
    // The clients always authenticate both packets. Also reject invalid signatures
    // before reserving a slot when the PHP sodium extension is available.
    if (function_exists('sodium_crypto_sign_verify_detached')) {
        $pk=base64_decode(strtr($author,'-_','+/'),true);
        $sig=base64_decode(strtr($packet['sig'],'-_','+/'),true);
        if (!sodium_crypto_sign_verify_detached($sig,json_encode($data,JSON_UNESCAPED_SLASHES),$pk)) failRequest(403);
    }
}
// A single, bounded file per installation outside the document root.
umask(0077);
$dir=sys_get_temp_dir().'/gnode-web-'.hash('sha256',__FILE__);
if(!is_dir($dir)&&!@mkdir($dir,0700)&&!is_dir($dir))failRequest(503);
if(is_link($dir)||(fileperms($dir)&0077)!==0||fileowner($dir)!==fileowner(__FILE__))failRequest(503);
$file=$dir.'/requests.json';
if(is_link($file))failRequest(503);
$f=fopen($file,'c+');
if(!$f||!flock($f,LOCK_EX))failRequest(503);
$store=json_decode(stream_get_contents($f),true)?:[];
$dirty=false;
foreach($store as $id=>$item)if($item['until']<$now){unset($store[$id]);$dirty=true;}
$out=['ok'=>true];
// The built-in public Community is the only Network with no referral
// on first launch. Cache one primary-signed public directory card for it.
if ($key==='V7Gx7-e8XrBgKONBRz4mtgLsluvQCEzUS166SQIXKBo' && function_exists('sodium_crypto_sign_verify_detached')) {
    $path=$dir.'/community.json';
    if(is_link($path))failRequest(503);
    $saved=is_file($path)?json_decode(file_get_contents($path),true):null;
    if ($action==='poll' && isset($r['community'])) {
        $card=$r['community'];
        $d=$card['data']??null;
        $sig=$card['sig']??null;
        if (($d['type']??'')==='gnode-public-v2' && ($d['key']??'')===$key &&
            is_int($d['expires']??null) && $d['expires']>$now*1000 && $d['expires']<($now+604860)*1000 &&
            $d['expires']>($saved['data']['expires']??0) && strlen(json_encode($card))<3000 &&
            is_string($sig) && preg_match('/^[a-zA-Z0-9_-]{86}$/D',$sig) &&
            sodium_crypto_sign_verify_detached(base64_decode(strtr($sig,'-_','+/')),json_encode($d,JSON_UNESCAPED_SLASHES|JSON_UNESCAPED_UNICODE),base64_decode(strtr($key,'-_','+/'))))
            file_put_contents($path,json_encode($card));
    }
    if ($action==='offer' && ($saved['data']['expires']??0)>$now*1000) $out['community']=$saved;
}
$id=$key.'.'.$sid;
if ($action==='offer') {
    $count=0;$ipCount=0;
    $ip=hash('sha256',$_SERVER['REMOTE_ADDR']);
    foreach($store as $item){
        if($item['key']===$key)$count++;
        if($item['ip']===$ip)$ipCount++;
    }
    if(isset($store[$id])||count($store)>=128||$count>=24||$ipCount>=32)failRequest(429);
    $store[$id]=['until'=>$now+55,'key'=>$key,'ip'=>$ip,'sid'=>$sid,'offer'=>$packet];
    $dirty=true;
} elseif ($action==='poll') {
    $out['offers']=[];
    foreach($store as $item)if($item['key']===$key && !isset($item['answer'])){
        $out['offers'][]=['sid'=>$item['sid'],'packet'=>$item['offer']];
    }
} elseif ($action==='answer') {
    if(!isset($store[$id])||isset($store[$id]['answer']))failRequest(409);
    unset($store[$id]['offer']);
    $store[$id]['answer']=$packet;
    $dirty=true;
} else {
    $out['packet']=$store[$id]['answer']??null;
}
if ($dirty) {
    rewind($f);ftruncate($f,0);
    if(!fwrite($f,json_encode($store))||!fflush($f))failRequest(503);
}
flock($f,LOCK_UN);fclose($f);
echo json_encode($out);

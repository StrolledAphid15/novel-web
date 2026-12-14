window.YeJian.textTools = (() => {
  // 高频简繁字对映射表（每对前简后繁，用于小说正文即时转换）
  const PAIRS =
    "万萬与與丑醜专專业業丛叢东東丝絲丢丟两兩严嚴丧喪个個临臨为為丽麗举舉么麼义義乌烏乐樂乔喬习習乡鄉书書买買乱亂争爭于於亏虧云雲亚亞产產亩畝亲親亵褻亿億仅僅从從仑侖仓倉仪儀们們价價众眾优優伙夥会會伞傘伟偉传傳伤傷伦倫伪偽体體余餘佣傭侠俠侣侶侦偵侧側侨僑俭儉债債倾傾偿償储儲儿兒兑兌党黨兰蘭关關兴興兹茲养養兽獸内內冈岡册冊写寫军軍农農冲沖决決况況冻凍净淨凄淒准準凉涼减減几幾凤鳳凭憑凯凱击擊凿鑿划劃刘劉则則刚剛创創删刪别別剂劑剑劍剥剝剧劇劝勸办辦务務动動励勵劲勁劳勞势勢勋勳区區医醫华華协協单單卖賣卢盧卫衛却卻卷捲厂廠厅廳历歷厉厲压壓厌厭厕廁厢廂县縣参參双雙发發变變叙敘叠疊只隻台臺叶葉号號叹嘆吓嚇吗嗎听聽启啟吴吳呐吶员員呜嗚咏詠咸鹹响響哑啞哗嘩哟喲唤喚问問乔喬单單喷噴吓嚇嚣囂严嚴团團园園国國图圖圆圓圣聖场場坏壞块塊坚堅坛壇坝壩坞塢坟墳坠墜垒壘垫墊堕墮涂塗尘塵墙牆垦墾壮壯声聲壳殼壶壺处處备備复複够夠头頭夸誇夹夾夺奪奋奮奖獎奥奧妇婦妈媽妆妝孙孫学學宁寧宝寶实實宠寵审審宪憲宫宮宽寬宾賓寝寢将將专專寻尋对對导導尔爾尘塵尝嘗尸屍尽盡层層属屬屡屢岁歲岂豈岗崗岛島岭嶺峡峽崭嶄巩固币幣帅帥师師帐帳带帶帮幫干乾并並广廣庄莊庆慶库庫应應庙廟庞龐废廢开開异異弃棄张張弥彌弯彎弹彈强強归歸当當录錄彻徹后後径徑从從忆憶忧憂怀懷态態总總恋戀恒恆恳懇恶惡恼惱悦悅悬懸惧懼惨慘惩懲惫憊惬愜愿願惯慣庆慶忧憂虑慮愤憤慑懾懒懶戏戲战戰户戶扑撲执執扩擴扫掃扬揚扰擾抚撫抛拋抢搶护護报報担擔拟擬拥擁拦攔拧擰拨撥择擇损損捡撿换換据據扫掃掷擲挥揮携攜摄攝摆擺摇搖摊攤撑撐扑撲撵攆击擊挤擠搁擱扩擴摆擺扰擾攒攢敌敵敛斂数數斋齋斗鬥断斷无無旧舊时時显顯晋晉晒曬晓曉暂暫历曆书書会會术術朴樸机機杀殺杂雜权權条條来來杨楊杰傑极極构構枢樞枪槍枫楓柜櫃标標栋棟栏欄树樹栖棲样樣桥橋梦夢检檢椭橢楼樓榄欖荣榮桩樁乐樂樱櫻欧歐欢歡归歸残殘杀殺壳殼毁毀毕畢气氣汇匯汉漢汤湯沟溝没沒沧滄况況泪淚泻瀉泼潑泽澤洁潔洒灑浅淺测測济濟浑渾浓濃涂塗涌湧涛濤涝澇涨漲润潤涧澗涩澀凉涼净淨渊淵渐漸渔漁渗滲温溫湾灣湿濕溃潰溅濺滚滾滥濫滨濱滩灘渍漬浆漿潜潛澜瀾浊濁灭滅灯燈灵靈灾災灿燦炉爐点點炼煉烂爛烦煩烧燒热熱烟煙爱愛牵牽牺犧状狀犹猶独獨狭狹狮獅狱獄猪豬猫貓献獻环環现現琐瑣琼瓊瑶瑤电電画畫异異当當疗療疯瘋痴癡疮瘡监監盘盤尽盡着著睁睜瞒瞞矫矯砖磚础礎硕碩确確礼禮离離种種积積称稱税稅稳穩穷窮窃竊窝窩竞競笔筆简簡篮籃筹籌签簽类類粮糧纠糾红紅约約级級纪紀纯純纱紗纲綱纳納纵縱纸紙纹紋纽紐线線练練组組绅紳细細织織终終绊絆经經结結绕繞绘繪给給络絡绝絕统統继繼绩績绪緒续續维維绵綿绷繃绸綢综綜绿綠缅緬缆纜缉緝编編缘緣缠纏缝縫缩縮纤纖网網罗羅罚罰罢罷翘翹习習职職联聯聪聰声聲肠腸肤膚肾腎肿腫胀脹胁脅胆膽胜勝脉脈脏臟脑腦脚腳脱脫脸臉腊臘腾騰台臺与與兴興举舉旧舊舰艦舱艙艳艷艺藝节節芦蘆苍蒼苏蘇苹蘋范範荣榮药藥庄莊茎莖华華萝蘿营營萧蕭萨薩葱蔥蒋蔣盖蓋蓝藍虚虛虫蟲虽雖虾蝦蚀蝕蚁蟻蜗蝸补補袜襪装裝裤褲见見观觀规規视視览覽觉覺触觸订訂计計认認讨討让讓训訓议議讯訊记記讲講许許论論设設访訪证證评評识識诉訴词詞译譯诗詩诚誠话話诞誕询詢该該详詳语語误誤诵誦请請诸諸诺諾读讀课課谁誰调調谅諒谈談谊誼谋謀谍諜谎謊谐諧谓謂谜謎谣謠谨謹谦謙贝貝贞貞负負贡貢财財责責贤賢败敗货貨质質贩販贪貧购購贯貫贱賤贴貼贵貴贷貸贸貿费費贺賀贼賊资資赏賞赔賠赖賴赚賺赛賽赞贊赠贈赢贏赶趕趋趨跃躍躯軀车車轨軌轩軒转轉轮輪软軟轰轟轻輕载載较較辅輔辆輛辈輩辉輝辑輯输輸辞辭辩辯边邊达達迁遷过過迈邁运運还還这這进進违違连連迟遲适適选選逊遜递遞遗遺邮郵邻鄰郑鄭采採释釋里裡鉴鑒针針钉釘钓釣钙鈣钟鐘钢鋼钠鈉钦欽钩鉤钱錢钻鑽铁鐵铃鈴铅鉛铜銅银銀销銷锁鎖锅鍋锋鋒错錯锦錦锡錫键鍵镜鏡长長门門闪閃闭閉问問闲閒间間闷悶闹鬧闻聞阁閣阅閱阳陽阴陰阵陣阶階际際陆陸陈陳险險随隨隐隱难難雾霧静靜韵韻页頁顶頂项項顺順须須顽頑顾顧顿頓预預领領颇頗颈頸频頻颗顆题題额額颜顏愿願颠顛风風飘飄飞飛饭飯饮飲饰飾饱飽饼餅馆館马馬驱驅驳駁驶駛驻駐驾駕验驗骑騎骗騙骚騷骤驟鱼魚鲜鮮鲁魯鸟鳥鸣鳴鸡雞鸭鴨鹅鵝鹰鷹盐鹽麦麥黄黃齐齊齿齒龄齡龙龍龟龜";

  const S2T = new Map();
  const T2S = new Map();
  for (let i = 0; i < PAIRS.length; i += 2) {
    const s = PAIRS[i];
    const t = PAIRS[i + 1];
    if (s && t && s !== t) {
      if (!S2T.has(s)) S2T.set(s, t);
      if (!T2S.has(t)) T2S.set(t, s);
    }
  }

  function convertText(input, mode = "none") {
    if (!input || mode === "none") return input;
    const map = mode === "s2t" ? S2T : mode === "t2s" ? T2S : null;
    if (!map) return input;
    let out = "";
    for (let i = 0; i < input.length; i++) {
      const ch = input[i];
      out += map.get(ch) || ch;
    }
    return out;
  }

  const PRESET_RULES = [
    { id: "preset-fanqie-ask", name: "去除常见求催更/求票语", pattern: "^.*?(求催更|求好评|求关注|求收藏|求月票|求推荐票|点点催更|加入书架|用爱发电).*$", replacement: "", isRegex: true, enabled: true },
    { id: "preset-author-note", name: "去除「作者有话说」行", pattern: "^\\s*(作者有话说|PS|ps|注)[:：].*$", replacement: "", isRegex: true, enabled: true },
    { id: "preset-weird-symbols", name: "去除常见乱码/特殊分割线", pattern: "[\\uFFFD\\u25A0-\\u25FF\\u2600-\\u26FF◆★☆※]+", replacement: "", isRegex: true, enabled: true }
  ];

  function compileRule(rule) {
    if (!rule || !rule.enabled || !rule.pattern) return null;
    if (!rule.isRegex) {
      return { type: "plain", pattern: rule.pattern, replacement: rule.replacement || "" };
    }
    try {
      return { type: "regex", regex: new RegExp(rule.pattern, "gm"), replacement: rule.replacement || "" };
    } catch {
      return null;
    }
  }

  function applyReplaceRules(text, rules) {
    if (!text || !Array.isArray(rules) || !rules.length) return text;
    let out = text;
    for (const rule of rules) {
      const compiled = compileRule(rule);
      if (!compiled) continue;
      if (compiled.type === "plain") {
        out = out.split(compiled.pattern).join(compiled.replacement);
      } else {
        out = out.replace(compiled.regex, compiled.replacement);
      }
    }
    return out;
  }

  function cleanParagraphs(paragraphs, globalRules = [], bookRules = [], t2sMode = "none") {
    const mergedRules = [...(Array.isArray(globalRules) ? globalRules : []), ...(Array.isArray(bookRules) ? bookRules : [])].filter((r) => r && r.enabled);
    const result = [];
    for (const raw of paragraphs) {
      let line = raw;
      if (mergedRules.length) line = applyReplaceRules(line, mergedRules);
      line = line.trim();
      if (!line) continue;
      if (t2sMode !== "none") line = convertText(line, t2sMode);
      result.push(line);
    }
    return result;
  }

  return { convertText, applyReplaceRules, cleanParagraphs, PRESET_RULES };
})();

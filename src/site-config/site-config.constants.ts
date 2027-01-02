export interface AssetRule {
    label: string;
    fallback: string;
    width: number;
    height: number;
    maxKB: number;
    group: string;
    animated?: boolean;
}

export const ASSETS: Record<string, AssetRule> = {
    logo: {
        label: "网站主Logo",
        fallback: "",
        width: 600,
        height: 160,
        maxKB: 500,
        group: "基础设置",
    },
    footerLogo: {
        label: "底部Logo",
        fallback: "",
        width: 600,
        height: 160,
        maxKB: 500,
        group: "基础设置",
    },
    favicon: {
        label: "浏览器图标",
        fallback: "",
        width: 64,
        height: 64,
        maxKB: 100,
        group: "基础设置",
    },
    hero: {
        label: "首页主展示图",
        fallback: "/images/icon.png",
        width: 1000,
        height: 1000,
        maxKB: 3072,
        group: "首页装修",
    },
    heroDesktop: {
        label: "电脑端横幅",
        fallback: "/images/header-homepage.png",
        width: 1920,
        height: 800,
        maxKB: 3072,
        group: "首页装修",
    },
    heroMobile: {
        label: "手机端横幅",
        fallback: "/images/header-res-homepage.png",
        width: 750,
        height: 1000,
        maxKB: 2048,
        group: "首页装修",
    },
    loading: {
        label: "网站加载动画",
        fallback: "/images/NeopuffoneLoading.gif",
        width: 400,
        height: 400,
        maxKB: 3072,
        group: "基础设置",
        animated: true,
    },
    customerService: {
        label: "客服指引图片",
        fallback: "https://vpa.s3.cn-north-1.jdcloud-oss.com/banner/me.png",
        width: 800,
        height: 800,
        maxKB: 2048,
        group: "基础设置",
    },
    wechatLogo: {
        label: "微信支付图标",
        fallback: "/images/payment/wechat-pay.svg",
        width: 128,
        height: 128,
        maxKB: 200,
        group: "支付素材",
    },
    alipayLogo: {
        label: "支付宝图标",
        fallback: "/images/payment/alipay.svg",
        width: 128,
        height: 128,
        maxKB: 200,
        group: "支付素材",
    },
    wechatProof: {
        label: "微信支付截图指引",
        fallback: "/images/proof-example.png",
        width: 1200,
        height: 1600,
        maxKB: 5120,
        group: "支付素材",
    },
    alipayProof: {
        label: "支付宝截图指引",
        fallback: "/images/alipay-proof-example.png",
        width: 1200,
        height: 1600,
        maxKB: 5120,
        group: "支付素材",
    },
};

for (const brand of ["relx", "yooz", "icemax", "gowif"]) {
    ASSETS[`brand_${brand}`] = {
        label: `${brand.toUpperCase()} 品牌Logo`,
        fallback: `/icons/${brand}.svg`,
        width: 400,
        height: 160,
        maxKB: 500,
        group: "品牌管理",
    };
}

for (const name of [
    "icon2", "icon3", "1231", "shandi1",
    "pic1", "pic2", "pic3", "pic5", "pic6",
    "pic7", "pic8", "pic9", "pic10", "pic11",
    "pic12", "pic13", "pic14", "pic15",
    "dress-style-1", "dress-style-2",
    "dress-style-3", "dress-style-4",
]) {
    ASSETS[`image_${name}`] = {
        label: `展示图片 ${name}`,
        fallback: `/images/${name}.png`,
        width: 800,
        height: 800,
        maxKB: 2048,
        group: "展示素材",
    };
}


// FESTIVAL_ASSETS_V1

// 原有品牌及展示素材支持 GIF
for (const rule of Object.values(ASSETS)) {
    rule.animated = true;
}

// 节日装饰素材
for (const [key, label] of [
    ["festivalLeft", "左侧动态灯笼"],
    ["festivalRight", "右侧动态灯笼"],
    ["festivalHero", "节日首页吉祥物"],
    ["festivalPersonal", "节日个人中心吉祥物"],
    ["festivalLogin", "节日登录页吉祥物"],
    ["festivalBanner", "节日动态横幅"],
    ["festivalWelcome", "节日欢迎动画素材"],
]) {
    ASSETS[key] = {
        label,
        fallback: "",
        width: 512,
        height: 512,
        maxKB: 5120,
        group: "节日动态素材",
        animated: true,
    };
}

// 底部导航默认及选中状态
for (const [key, label] of [
    ["shop", "商品"],
    ["cart", "购物车"],
    ["orders", "订单"],
    ["personal", "个人中心"],
]) {
    for (const active of [false, true]) {
        ASSETS[`nav_${key}${active ? "_active" : ""}`] = {
            label: `${label} · ${active ? "选中" : "默认"}图标`,
            fallback: "",
            width: 128,
            height: 128,
            maxKB: 1024,
            group: "底部导航装修",
            animated: true,
        };
    }
}

import { createHash } from "node:crypto";

export interface LogisticsResult {
    status: "success" | "empty" | "unavailable";
    latest: {
        time: string;
        description: string;
    } | null;
    queriedAt: string;
    stale: boolean;
}

interface CacheEntry {
    expiresAt: number;
    result: LogisticsResult;
}

const cache = new Map<string, CacheEntry>();

const pending = new Map<
    string,
    Promise<LogisticsResult>
>();

const CACHE_TTL = 40 * 60 * 1000;
const ERROR_TTL = 40 * 60 * 1000;
const MAX_CACHE = 2000;

function saveCache(
    key: string,
    result: LogisticsResult,
    ttl: number,
) {
    cache.delete(key);

    cache.set(key, {
        result,
        expiresAt: Date.now() + ttl,
    });

    while (cache.size > MAX_CACHE) {
        const oldest = cache.keys().next().value;

        if (oldest === undefined) break;

        cache.delete(oldest);
    }
}

function isObject(
    value: unknown,
): value is Record<string, unknown> {
    return (
        typeof value === "object" &&
        value !== null &&
        !Array.isArray(value)
    );
}

function readString(
    row: Record<string, unknown>,
    keys: string[],
): string {
    for (const key of keys) {
        const value = row[key];

        if (
            typeof value === "string" &&
            value.trim()
        ) {
            return value.trim();
        }
    }

    return "";
}

// 兼容常见物流轨迹返回格式
function parseTracks(payload: unknown) {
    const tracks: {
        time: string;
        description: string;
        timestamp: number;
    }[] = [];

    function visit(value: unknown, depth = 0) {
        if (depth > 8) return;

        if (Array.isArray(value)) {
            for (const row of value) {
                visit(row, depth + 1);
            }

            return;
        }

        if (!isObject(value)) return;

        const time = readString(value, [
            "time",
            "ftime",
            "theLastTime",
            "acceptTime",
            "AcceptTime",
            "accept_time",
            "AcceptDateTime",
            "operateTime",
            "operate_time",
            "datetime",
            "date",
            "timestamp",
            "scanTime",
        ]);

        const description = readString(value, [
            "context",
            "theLastMessage",
            "description",
            "desc",
            "AcceptStation",
            "acceptStation",
            "accept_station",
            "content",
            "statusDescription",
            "status_description",
            "remark",
            "scanContent",
        ]);

        if (time && description) {
            const normalized = time
                .replace(/\//g, "-")
                .replace(" ", "T");

            const hasTimezone =
                /(?:Z|[+-]\d{2}:?\d{2})$/i.test(
                    normalized,
                );

            const timestamp = Date.parse(
                hasTimezone
                    ? normalized
                    : normalized + "+08:00",
            );

            if (Number.isFinite(timestamp)) {
                tracks.push({
                    time,
                    description: description.slice(0, 2000),
                    timestamp,
                });
            }
        }

        for (const key of [
            "data",
            "result",
            "content",
            "list",
            "traces",
            "Traces",
            "tracks",
            "trajectory",
            "trajectories",
            "logistics",
            "express",
            "details",
            "routes",
            "records",
        ]) {
            if (key in value) {
                visit(value[key], depth + 1);
            }
        }
    }

    visit(payload);

    tracks.sort(
        (a, b) => b.timestamp - a.timestamp,
    );

    return tracks;
}

async function requestLogistics(
    trackingNo: string,
    mobileLast4: string,
): Promise<LogisticsResult> {
    const apiUrl = process.env.LOGISTICS_API_URL;
    const adminId = Number(
        process.env.LOGISTICS_ADMIN_ID,
    );
    const key = process.env.LOGISTICS_API_KEY;

    if (
        !apiUrl ||
        !key ||
        !Number.isSafeInteger(adminId) ||
        adminId <= 0
    ) {
        throw new Error("物流接口尚未配置");
    }

    const response = await fetch(apiUrl, {
        method: "POST",
        redirect: "error",
        headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
        },
        body: JSON.stringify({
            admin_id: adminId,
            key,
            mark: "trajectory",
            content: {
                express_no: trackingNo,
                ...(mobileLast4
                    ? { mobile_last4: mobileLast4 }
                    : {}),
            },
        }),
        signal: AbortSignal.timeout(10000),
    });

    if (!response.ok) {
        throw new Error(
            `物流接口请求失败: ${response.status}`,
        );
    }

    const payload: unknown = await response.json();

    if (!isObject(payload) && !Array.isArray(payload)) {
        throw new Error("物流接口返回格式异常");
    }

    if (
        isObject(payload) &&
        (
            payload.success === false ||
            payload.Success === false ||
            payload.error === true
        )
    ) {
        throw new Error("物流服务查询失败");
    }

    if (
        isObject(payload) &&
        payload.code !== undefined &&
        String(payload.code) !== "1"
    ) {
        console.warn("[Logistics] 第三方业务查询失败", {
            code: payload.code,
        });

        throw new Error("第三方物流查询失败");
    }

    const tracks = parseTracks(payload);

    console.info("[Logistics] 查询结果", {
        code: isObject(payload) ? payload.code : undefined,
        trackCount: tracks.length,
    });
    const latest = tracks[0];

    return {
        status: latest ? "success" : "empty",
        latest: latest
            ? {
                time: latest.time,
                description: latest.description,
            }
            : null,
        queriedAt: new Date().toISOString(),
        stale: false,
    };
}

// 优先使用订单快递公司，其次识别运单号
function detectCarrier(
    trackingNo: string,
    shippingCompany?: string | null,
): "SF" | "ZTO" | "OTHER" {
    const company = (shippingCompany || "")
        .trim()
        .toUpperCase();

    const no = trackingNo.toUpperCase();

    if (
        company.includes("顺丰") ||
        company.includes("SFEXPRESS") ||
        company === "SF"
    ) {
        return "SF";
    }

    if (
        company.includes("中通") ||
        company.includes("ZTO")
    ) {
        return "ZTO";
    }

    if (/^SF\d+$/.test(no)) {
        return "SF";
    }

    if (/^ZTO\d+$/.test(no)) {
        return "ZTO";
    }

    return "OTHER";
}

function getMobileLast4(
    receiverPhone?: string | null,
): string {
    const phone = (receiverPhone || "")
        .replace(/[\s()-]/g, "")
        .replace(/^(?:\+86|0086)(?=1[3-9]\d{9}$)/, "");

    if (!/^1[3-9]\d{9}$/.test(phone)) {
        return "";
    }

    return phone.slice(-4);
}

export async function queryLogistics(
    trackingNo: string,
    receiverPhone?: string | null,
    shippingCompany?: string | null,
): Promise<LogisticsResult> {
    const expressNo = trackingNo.trim().toUpperCase();

    const carrier = detectCarrier(
        expressNo,
        shippingCompany,
    );

    const mobileLast4 = getMobileLast4(receiverPhone);

    const requiresMobile =
        carrier === "SF" || carrier === "ZTO";

    if (
        !expressNo ||
        expressNo.length > 100 ||
        (requiresMobile && !mobileLast4)
    ) {
        console.warn("[Logistics] 查询参数不完整", {
            carrier,
            requiresMobile,
            hasMobileLast4: Boolean(mobileLast4),
        });

        return {
            status: "unavailable",
            latest: null,
            queriedAt: new Date().toISOString(),
            stale: false,
        };
    }

    const cacheKey = createHash("sha256")
        .update(
            JSON.stringify([carrier, expressNo, mobileLast4]),
        )
        .digest("hex");

    const cached = cache.get(cacheKey);

    if (
        cached &&
        cached.expiresAt > Date.now()
    ) {
        return cached.result;
    }

    const running = pending.get(cacheKey);

    if (running) return running;

    const task = (async () => {
        try {
            const result = await requestLogistics(
                expressNo,
                mobileLast4,
            );

            // 无新轨迹时保留之前成功查询的记录
            if (
                !result.latest &&
                cached?.result.latest
            ) {
                const previous = {
                    ...cached.result,
                    stale: true,
                };

                saveCache(
                    cacheKey,
                    previous,
                    ERROR_TTL,
                );

                return previous;
            }

            saveCache(cacheKey, result, CACHE_TTL);

            return result;
        } catch {
            const result: LogisticsResult =
                cached?.result.latest
                    ? {
                        ...cached.result,
                        stale: true,
                    }
                    : {
                        status: "unavailable",
                        latest: null,
                        queriedAt:
                            new Date().toISOString(),
                        stale: false,
                    };

            saveCache(
                cacheKey,
                result,
                ERROR_TTL,
            );

            return result;
        } finally {
            pending.delete(cacheKey);
        }
    })();

    pending.set(cacheKey, task);

    return task;
}

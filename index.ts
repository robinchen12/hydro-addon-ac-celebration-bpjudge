import {
    Context, Handler, Logger, NotFoundError, PERM, PermissionError, PRIV, SettingModel, Types, db, param,
} from 'hydrooj';

const logger = new Logger('ac-celebration');

/**
 * AC 弹窗（ac-celebration-bpjudge）
 *
 * 后端做三件事：
 *   1. 三个系统设置：图片地址（可多行随机）、展示时长、比赛里是否显示
 *   2. 在记录页 / 题目页渲染前，把上面几个值和当前记录塞进 UiContext
 *   3. 提供一个只读 JSON 接口 /ac-popup/record/:rid
 *      —— 记录详情页的 socket 每次只推 { status, status_html, summary_html }，
 *         没有逐测试点的数据；前端要在「状态变成最终态」的那一刻画出逐点图标，
 *         所以由前端拿到状态变化后再来这里取一次 testCases。
 *         只有记录本人（或有 PERM_VIEW_RECORD 的人）能取。
 *
 * 前端在 public/ac/ 下（ac-popup.js + ac-popup.css），由本插件覆盖的两个模板引入：
 *   - templates/record_detail_status.html   （记录详情页）
 *   - templates/partials/problem_sidebar.html（题目详情页，含作业/比赛里的题目页）
 *
 * 历史说明：本插件原本把弹窗逻辑写在 frontend/*.page.ts 里，但本实例的
 * ui-default 构建只扫自己的 pages/ 目录（misc/PageLoader.js 里硬编码 require.context('../pages/')），
 * 插件 frontend/ 下的页面不会被打包，所以那条路从来没生效过；现已改为上面的 public 资源方式。
 * 顺带也去掉了对 npm 包 sweetalert2 的依赖（原来的弹窗样式改成自绘遮罩）。
 */

interface TestCaseLike {
    id?: number;
    subtaskId?: number;
    status?: number;
    score?: number;
    time?: number;
    memory?: number;
    message?: string;
}

class AcRecordJsonHandler extends Handler {
    @param('rid', Types.ObjectId)
    async get(domainId: string, rid: any) {
        // 按 _id 直接查：题目页可能在 /d/<domain>/ 下，而路由本身挂在根路径，
        // 用路由 domainId 过滤会把非 system 域的记录挡掉。
        const rdoc: any = await db.collection('record').findOne({ _id: rid });
        if (!rdoc) throw new NotFoundError('record');
        const mine = Number(rdoc.uid) === Number(this.user._id);
        if (!mine && !this.user.hasPerm(PERM.PERM_VIEW_RECORD)) throw new PermissionError(PERM.PERM_VIEW_RECORD);

        const testCases = (rdoc.testCases || []) as TestCaseLike[];
        this.response.body = {
            _id: String(rdoc._id),
            domainId: rdoc.domainId || domainId,
            status: rdoc.status,
            score: rdoc.score || 0,
            uid: rdoc.uid,
            lang: rdoc.lang,
            contest: rdoc.contest ? String(rdoc.contest) : null,
            subtasks: rdoc.subtasks || null,
            testCases: testCases.map((c) => ({
                id: c.id,
                subtaskId: c.subtaskId,
                status: c.status,
                score: c.score,
                time: c.time,
                memory: c.memory,
                message: c.message ? String(c.message).slice(0, 200) : '',
            })),
        };
    }
}

export async function apply(ctx: Context) {
    ctx.inject(['setting'], (c) => {
        c.setting.SystemSetting(
            SettingModel.Setting('acImage', 'acImage.duration', 3500, 'number', 'Image display duration', 'display duration(ms)'),
            SettingModel.Setting('acImage', 'acImage.url', '/ac-congrats.webp', 'textarea', 'Image url', '图片链接（每行一个，随机挑一张）'),
            SettingModel.Setting('acImage', 'acImage.showInContest', true, 'boolean', 'Show In Contest', 'Show in contest submission (include homework)'),
        );
    });
    ctx.i18n.load('zh', {
        'Show in contest submission (include homework)': '在比赛提交中显示结果弹窗（包含作业）',
        'Image display duration': '弹窗展示时长（毫秒）',
        'Image url': '通过时展示的图片',
    });

    /** 把设置与当前记录塞进 UiContext（供 public/ac/ac-popup.js 读取） */
    const injectUi = (that: any, withRdoc: boolean) => {
        try {
            if (!that || !that.UiContext) return;
            const duration = ctx.setting.get('acImage.duration');
            const imgUrl = ctx.setting.get('acImage.url');
            const showInContest = ctx.setting.get('acImage.showInContest');
            const imgUrls = String(imgUrl || '').split('\n').map((u) => u.trim()).filter((u) => u);
            const selectedUrl = imgUrls.length > 0
                ? imgUrls[Math.floor(Math.random() * imgUrls.length)]
                : '/ac-congrats.webp';

            that.UiContext.acImgDuration = duration;
            that.UiContext.acImgUrl = selectedUrl;
            that.UiContext.showInContest = showInContest;
            if (withRdoc && that.response && that.response.body && that.response.body.rdoc) {
                that.UiContext.rdoc = that.response.body.rdoc;
            }
        } catch (e) {
            logger.warn('inject UiContext failed: %s', e?.message || e);
        }
    };

    ctx.on('handler/after/RecordDetail#get', (that: any) => injectUi(that, true));
    ctx.on('handler/after/ProblemDetail#get', (that: any) => injectUi(that, false));

    ctx.Route('ac_popup_record', '/ac-popup/record/:rid', AcRecordJsonHandler, PRIV.PRIV_USER_PROFILE);

    logger.info('ac-celebration addon initialized');
}

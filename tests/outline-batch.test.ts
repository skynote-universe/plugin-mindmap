/**
 * @file outline-batch.test.ts
 * @description 思维导图无副作用公开批量大纲 API (createMindmapFromOutline / appendOutlineChildren) 回归测试
 */

import { describe, expect, it } from 'vitest';
import { SkyNoteEngine } from '@skynote/core';
import { BasicNodesPlugin } from '@skynote/plugins-basic';
import { MindmapPlugin, type OutlineTopic } from '../src';

function createSetup() {
  const mindmap = new MindmapPlugin();
  const engine = new SkyNoteEngine().use(new BasicNodesPlugin()).use(mindmap);
  return { engine, mindmap, store: engine.documentStore };
}

describe('MindmapPlugin 无副作用批量大纲 API', () => {
  it('createMindmapFromOutline 按大纲批量建图，不修改选区、不进入文字编辑，支持一步撤销', () => {
    const { engine, mindmap, store } = createSetup();
    const existingId = store.createNode({ nodeType: 'sticky', x: 0, y: 0 })!;
    engine.session.setSelection({ nodeIds: [existingId], connectorIds: [] });

    let textEditingRequested = false;
    engine.session.onTextEditRequest(() => {
      textEditingRequested = true;
    });

    const outline: OutlineTopic = {
      text: '产品规划',
      children: [
        { text: '目标用户', children: [{ text: '独立开发者', children: [] }] },
        { text: '核心能力', children: [] },
        { text: '商业模式', children: [] }
      ]
    };

    const result = mindmap.createMindmapFromOutline({ x: 400, y: 200 }, outline, { structure: 'both' });
    expect(result).not.toBeNull();
    expect(result!.nodeIds.length).toBe(5);
    expect([...engine.session.selectedNodeIds]).toEqual([existingId]);
    expect(textEditingRequested).toBe(false);

    const nodes = store.getView().content.nodes;
    const rootText = nodes[result!.rootId]?.textBlocks?.[0]?.runs.map((r) => r.text).join('');
    expect(rootText).toBe('产品规划');

    // 一步撤销完整回退 5 个节点
    expect(store.undo()).toBe(true);
    expect(Object.keys(store.getView().content.nodes)).toEqual([existingId]);
  });

  it('appendOutlineChildren 自动展开折叠父节点、不修改选区且可并入宿主 document.batch() 一步撤销', () => {
    const { engine, mindmap, store } = createSetup();
    const created = mindmap.createMindmapFromOutline(
      { x: 0, y: 0 },
      { text: '中心', children: [{ text: '分支 A', children: [{ text: '旧子节点', children: [] }] }] }
    )!;
    const branchId = created.nodeIds[1];
    mindmap.setCollapsed(branchId, true);
    expect(mindmap.getFoldState(branchId)?.collapsed).toBe(true);

    engine.session.setSelection({ nodeIds: [created.rootId], connectorIds: [] });
    let textEditingRequested = false;
    engine.session.onTextEditRequest(() => {
      textEditingRequested = true;
    });

    const added = store.batch(
      () =>
        mindmap.appendOutlineChildren(branchId, [
          { text: '新子主题 1', children: [{ text: '孙主题 1-1', children: [] }] },
          { text: '新子主题 2', children: [] }
        ]),
      'AI 批量扩展'
    );

    expect(added.length).toBe(3);
    expect(mindmap.getFoldState(branchId)?.collapsed).toBe(false);
    expect([...engine.session.selectedNodeIds]).toEqual([created.rootId]);
    expect(textEditingRequested).toBe(false);

    // 一步撤销回退本次批量扩展
    expect(store.undo()).toBe(true);
    for (const id of added) {
      expect(store.getView().content.nodes[id]).toBeUndefined();
    }
  });
});

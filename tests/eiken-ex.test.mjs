import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import vm from 'node:vm';
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const context = vm.createContext({window:{addEventListener(){}},document:{addEventListener(){}}});
vm.runInContext(script, context);
const counts = {'eiken-pre2':1450,'eiken-2':2020,'eiken-pre1':2412,'eiken-1':2946};
for (const [key,max] of Object.entries(counts)) {
  test(key + ' CSV, selector and range', () => {
    const source = readFileSync(new URL('../'+key+'.csv', import.meta.url),'utf8');
    context.source = source; context.max = max; context.key = key;
    const result = vm.runInContext('parseEikenCSV(source, max)', context);
    assert.equal(result.length,max);
    assert.ok(result.every((w,i)=>w.no===i+1 && w.word.trim() && w.meaning.trim()));
    assert.equal(vm.runInContext('BOOK_MAX[key]',context),max);
    assert.ok(html.includes('data-book="'+key+'"'));
  });
}
test('quoted commas and quotes', () => {
  context.source = 'no,word,meaning\r\n"1","a,b","say ""yes"""\r\n';
  const word = vm.runInContext('parseEikenCSV(source, 1)[0]',context);
  assert.equal(word.word,'a,b'); assert.equal(word.meaning,'say "yes"');
});
test('invalid or incomplete EX rejected; old Target parser unchanged', () => {
  assert.throws(()=>vm.runInContext('parseEikenCSV(source, 2)',context));
  context.source='No.,Word,Meaning\n1,word,one,two\n';
  const word=vm.runInContext('parseCSV(source)[0]',context);
  assert.equal(word.word,'word');assert.equal(word.meaning,'one,two');
});

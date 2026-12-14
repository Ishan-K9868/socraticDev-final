import type { LanguageId } from './types';

function checkout(typed: boolean) {
    const n = typed ? ': number' : '';
    const list = typed ? ': number[]' : '';
    return `function subtotal(prices${list})${n} {
    let total = 0;
    for (const price of prices) {
        total += price;
    }
    return total;
}

function discount(amount${n})${n} {
    return amount >= 50 ? 10 : 0;
}

function checkout(cart${list})${n} {
    const amount = subtotal(cart);
    const due = amount - discount(amount);
    return due;
}

console.log(checkout([18, 25, 12]));`;
}

export const examples: Record<LanguageId, string> = {
    python: `def subtotal(prices):
    total = 0
    for price in prices:
        total += price
    return total


def discount(amount):
    if amount >= 50:
        return 10
    return 0


def checkout(cart):
    amount = subtotal(cart)
    due = amount - discount(amount)
    return due


basket = [18, 25, 12]
print(checkout(basket))`,
    javascript: checkout(false),
    typescript: checkout(true),
    java: `class Cart {
    static int discount(int amount) {
        return amount >= 50 ? 10 : 0;
    }

    static int checkout(int[] prices) {
        int total = 0;
        for (int price : prices) total += price;
        return total - discount(total);
    }

    public static void main(String[] args) {
        int[] cart = {18, 25, 12};
        System.out.println(checkout(cart));
    }
}`,
    c: `#include <stdio.h>

int discount(int total) {
    return total >= 50 ? 10 : 0;
}

int checkout(int cart[], int count) {
    int total = 0;
    for (int i = 0; i < count; i++)
        total += cart[i];
    return total - discount(total);
}

int main(void) {
    int cart[] = {18, 25, 12};
    printf("%d\\n", checkout(cart, 3));
    return 0;
}`,
    cpp: `#include <iostream>
#include <vector>

int discount(int total) {
    return total >= 50 ? 10 : 0;
}

int checkout(const std::vector<int>& cart) {
    int total = 0;
    for (int price : cart) total += price;
    return total - discount(total);
}

int main() {
    std::cout << checkout({18, 25, 12});
}`,
    csharp: `using System;

class Cart {
    static int Discount(int total) {
        return total >= 50 ? 10 : 0;
    }

    static int Checkout(int[] prices) {
        int total = 0;
        foreach (int price in prices)
            total += price;
        return total - Discount(total);
    }

    static void Main() {
        int[] cart = {18, 25, 12};
        Console.WriteLine(Checkout(cart));
    }
}`,
    go: `package main

import "fmt"

func discount(total int) int {
    if total >= 50 {
        return 10
    }
    return 0
}

func checkout(cart []int) int {
    total := 0
    for _, price := range cart {
        total += price
    }
    return total - discount(total)
}

func main() {
    fmt.Println(checkout([]int{18, 25, 12}))
}
`,
    rust: `fn discount(total: i32) -> i32 {
    if total >= 50 { 10 } else { 0 }
}

fn checkout(cart: &[i32]) -> i32 {
    let total = cart.iter().sum();
    total - discount(total)
}

fn main() {
    let due = checkout(&[18, 25, 12]);
    println!("{}", due);
}`,
    ruby: `def discount(total)
  total >= 50 ? 10 : 0
end

def checkout(cart)
  total = cart.sum
  total - discount(total)
end

puts checkout([18, 25, 12])`,
};

export function recursion(language: 'python' | 'javascript' | 'typescript') {
    if (language === 'python') return `def factorial(n):
    if n <= 1:
        return 1
    return n * factorial(n - 1)


print(factorial(5))`;
    const n = language === 'typescript' ? ': number' : '';
    return `function factorial(n${n})${n} {
    if (n <= 1) return 1;
    return n * factorial(n - 1);
}

console.log(factorial(5));`;
}

export function structures(language: LanguageId, sample: string) {
    const python = language === 'python';
    if (sample === 'recursion') {
        if (language === 'java') return `class Factorial {
    static int factorial(int n) {
        if (n <= 1) return 1;
        return n * factorial(n - 1);
    }

    public static void main(String[] args) {
        System.out.println(factorial(5));
    }
}`;
        if (language === 'cpp') return `#include <iostream>

int factorial(int n) {
    if (n <= 1) return 1;
    return n * factorial(n - 1);
}

int main() {
    std::cout << factorial(5) << std::endl;
}`;
        return recursion(python ? 'python' : language === 'javascript' ? 'javascript' : 'typescript');
    }
    if (sample === 'sort') {
        if (python) return `items = [7, 2, 5, 1]
alias = items
for i in range(1, len(items)):
    j = i
    while j > 0 and items[j - 1] > items[j]:
        items[j - 1], items[j] = items[j], items[j - 1]
        j -= 1
print(alias)`;
        const java = language === 'java';
        const cpp = language === 'cpp';
        const typed = java || cpp;
        const declaration = java ? 'int[] items = {7, 2, 5, 1};' : cpp ? 'std::vector<int> items = {7, 2, 5, 1};' : 'const items = [7, 2, 5, 1];\nconst alias = items;';
        const length = cpp ? 'items.size()' : 'items.length';
        const type = typed ? 'int' : 'let';
        const body = `${declaration}
for (${type} i = 1; i < ${length}; i++) {
    ${type} j = i;
    while (j > 0 && items[j - 1] > items[j]) {
        ${type} old = items[j - 1];
        items[j - 1] = items[j];
        items[j] = old;
        j--;
    }
}`;
        const indent = (pad: string) => body.split('\n').map(l => pad + l).join('\n');
        if (java) return `class Sort {
    public static void main(String[] args) {
${indent('        ')}
        for (int x : items) System.out.println(x);
    }
}`;
        if (cpp) return `#include <iostream>
#include <vector>
int main() {
${indent('    ')}
    for (int x : items) std::cout << x << std::endl;
}`;
        return body + '\nconsole.log(alias);';
    }
    if (language === 'java' || language === 'cpp') {
        const java = language === 'java';
        if (sample === 'frequency') return java ? `import java.util.*;

public class Frequency {
    public static void main(String[] args) {
        Scanner in = new Scanner(System.in);
        int n = in.nextInt();
        Map<Integer, Integer> counts = new HashMap<>();
        for (int i = 0; i < n; i++) {
            int value = in.nextInt();
            counts.merge(value, 1, Integer::sum);
        }
        System.out.println(new TreeMap<>(counts));
    }
}` : `#include <iostream>
#include <map>
using namespace std;

int main() {
    int n;
    if (!(cin >> n)) return 1;
    map<int, int> counts;
    for (int i = 0; i < n; ++i) {
        int value;
        if (!(cin >> value)) return 1;
        counts[value]++;
    }
    for (auto [key, count] : counts) {
        cout << key << " -> " << count << endl;
    }
}`;
        const list = sample === 'list';
        const body = list ? `Node tail = new Node(8);
Node head = new Node(3);
head.next = tail;
Node middle = new Node(5);
middle.next = tail;
head.next = middle;
Node cursor = head;
while (cursor != null) {
    System.out.println(cursor.value);
    cursor = cursor.next;
}` : `Node root = new Node(6);
root.left = new Node(2);
root.right = new Node(9);
root.left.right = new Node(4);
root.right.left = new Node(7);
Node leaf = root.left.right;
leaf.value++;
System.out.println(leaf.value);`;
        const indent = (text: string, pad: string) => text.split('\n').map(line => pad + line).join('\n');
        if (java) return `class Node {
    int value;
    Node ${list ? 'next' : 'left, right'};
    Node(int value) { this.value = value; }
}

public class Main {
    public static void main(String[] args) {
${indent(body, '        ')}
    }
}`;
        const cpp = list ? `Node* tail = new Node(8);
Node* head = new Node(3);
head->next = tail;
Node* middle = new Node(5);
middle->next = tail;
head->next = middle;
Node* cursor = head;
while (cursor != nullptr) {
    std::cout << cursor->value << std::endl;
    cursor = cursor->next;
}` : `Node* root = new Node(6);
root->left = new Node(2);
root->right = new Node(9);
root->left->right = new Node(4);
root->right->left = new Node(7);
Node* leaf = root->left->right;
leaf->value++;
std::cout << leaf->value << std::endl;`;
        return `#include <iostream>
struct Node {
    int value;
    Node *${list ? 'next = nullptr' : 'left = nullptr, *right = nullptr'};
    explicit Node(int v) : value(v) {}
};

int main() {
${indent(cpp, '    ')}
}`;
    }
    if (sample === 'list') return python ? `tail = {"value": 8, "next": None}
head = {"value": 3, "next": tail}
middle = {"value": 5, "next": tail}
head["next"] = middle
cursor = head
while cursor:
    print(cursor["value"])
    cursor = cursor["next"]` : `const tail = {value: 8, next: null};
const head = {value: 3, next: tail};
const middle = {value: 5, next: tail};
head.next = middle;
let cursor = head;
while (cursor) {
    console.log(cursor.value);
    cursor = cursor.next;
}`;
    return python ? `left = {"value": 2}
right = {"value": 9}
root = {"value": 6, "left": left, "right": right}
left["right"] = {"value": 4}
right["left"] = {"value": 7}
leaf = left["right"]
leaf["value"] += 1
print(root["left"]["right"]["value"])` : `const left = {value: 2};
const right = {value: 9};
const root = {value: 6, left, right};
left.right = {value: 4};
right.left = {value: 7};
const leaf = left.right;
leaf.value += 1;
console.log(root.left.right.value);`;
}

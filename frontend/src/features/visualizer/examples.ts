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

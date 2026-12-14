// Keep short language-native programs together so the same concept can be
// explained, completed and traced without silently switching to Python.
const js = [
    'const fruits = ["apple", "banana", "cherry"];\nfor (const fruit of fruits) {\n    console.log(fruit);\n}',
    'const age = 18;\nif (age >= 18) {\n    console.log("You can vote!");\n} else {\n    console.log("Too young to vote");\n}',
    'function greet(name) {\n    return "Hello, " + name + "!";\n}\nconsole.log(greet("Alice"));',
    'let count = 0;\nwhile (count < 5) {\n    console.log(count);\n    count += 1;\n}',
];
export const programs: Record<string, string[]> = {
    javascript: js,
    typescript: [
        js[0].replace('fruits =', 'fruits: string[] ='),
        js[1].replace('age =', 'age: number ='),
        js[2].replace('(name)', '(name: string): string'),
        js[3].replace('count =', 'count: number ='),
    ],
    java: [
        'String[] fruits = {"apple", "banana", "cherry"};\nfor (String fruit : fruits) {\n    System.out.println(fruit);\n}',
        'int age = 18;\nif (age >= 18) {\n    System.out.println("You can vote!");\n} else {\n    System.out.println("Too young to vote");\n}',
        'static String greet(String name) {\n    return "Hello, " + name + "!";\n}\nstatic void run() { System.out.println(greet("Alice")); }\n// Call run()',
        'int count = 0;\nwhile (count < 5) {\n    System.out.println(count);\n    count += 1;\n}',
    ],
    cpp: [
        'for (auto fruit : {"apple", "banana", "cherry"}) {\n    std::cout << fruit << std::endl;\n}',
        'int age = 18;\nif (age >= 18) {\n    std::cout << "You can vote!";\n} else {\n    std::cout << "Too young to vote";\n}',
        'std::string greet(std::string name) {\n    return "Hello, " + name + "!";\n}\nint main() { std::cout << greet("Alice"); }',
        'int count = 0;\nwhile (count < 5) {\n    std::cout << count << std::endl;\n    count += 1;\n}',
    ],
    go: [
        'fruits := []string{"apple", "banana", "cherry"}\nfor _, fruit := range fruits {\n    fmt.Println(fruit)\n}',
        'age := 18\nif age >= 18 {\n    fmt.Println("You can vote!")\n} else {\n    fmt.Println("Too young to vote")\n}',
        'func greet(name string) string {\n    return "Hello, " + name + "!"\n}\nfunc main() { fmt.Println(greet("Alice")) }',
        'count := 0\nfor count < 5 {\n    fmt.Println(count)\n    count += 1\n}',
    ],
    rust: [
        'let fruits = ["apple", "banana", "cherry"];\nfor fruit in fruits {\n    println!("{}", fruit);\n}',
        'let age = 18;\nif age >= 18 {\n    println!("You can vote!");\n} else {\n    println!("Too young to vote");\n}',
        'fn greet(name: &str) -> String {\n    format!("Hello, {}!", name)\n}\nfn main() { println!("{}", greet("Alice")); }',
        'let mut count = 0;\nwhile count < 5 {\n    println!("{}", count);\n    count += 1;\n}',
    ],
};

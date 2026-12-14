// Each exercise starts from a working reference. A patch changes exactly one line.
export interface Patch {
    lineNumber: number;
    description: string;
    hint: string;
    fix: string;
    alternative: string;
}
export interface SurgeryExample {
    title: string;
    description: string;
    buggyCode: string;
    correctCode: string;
    bugs: Patch[];
    language: string;
}

export const SURGERY_EXAMPLES: Record<string, SurgeryExample[]> = {
    python: [
        {
            "title": "Binary Search",
            "description": "A one-item search is skipped. Searching above the midpoint can hang.",
            "language": "python",
            "buggyCode": "def binary_search(arr, target):\n    left = 0\n    right = len(arr) - 1\n    while left < right:\n        mid = (left + right) // 2\n        if arr[mid] == target:\n            return mid\n        elif arr[mid] < target:\n            left = mid\n        else:\n            right = mid - 1\n    return -1",
            "correctCode": "def binary_search(arr, target):\n    left = 0\n    right = len(arr) - 1\n    while left <= right:\n        mid = (left + right) // 2\n        if arr[mid] == target:\n            return mid\n        elif arr[mid] < target:\n            left = mid + 1\n        else:\n            right = mid - 1\n    return -1",
            "bugs": [
                {
                    "lineNumber": 4,
                    "description": "An inclusive interval still contains one element when its bounds meet.",
                    "hint": "What should happen when the bounds meet?",
                    "fix": "while left <= right:",
                    "alternative": "while left >= right:"
                },
                {
                    "lineNumber": 9,
                    "description": "The midpoint was checked already. Exclude it from the next interval.",
                    "hint": "Every step must shrink the interval.",
                    "fix": "left = mid + 1",
                    "alternative": "left = mid - 1"
                }
            ]
        },
        {
            "title": "Find Maximum",
            "description": "Negative inputs can return a value outside the array.",
            "language": "python",
            "buggyCode": "def find_max(arr):\n    if not arr:\n        return None\n    max_val = 0\n    for i in range(1, len(arr)):\n        if arr[i] > max_val:\n            max_val = arr[i]\n    return max_val",
            "correctCode": "def find_max(arr):\n    if not arr:\n        return None\n    max_val = arr[0]\n    for i in range(1, len(arr)):\n        if arr[i] > max_val:\n            max_val = arr[i]\n    return max_val",
            "bugs": [
                {
                    "lineNumber": 4,
                    "description": "Seed the maximum with an actual element after checking for empty input.",
                    "hint": "Try a single negative number.",
                    "fix": "max_val = arr[0]",
                    "alternative": "max_val = 1"
                }
            ]
        },
        {
            "title": "Sum Nested Array",
            "description": "Nested numbers reduce the sum.",
            "language": "python",
            "buggyCode": "def sum_nested(arr):\n    total = 0\n    for item in arr:\n        if isinstance(item, list):\n            total -= sum_nested(item)\n        else:\n            total += item\n    return total",
            "correctCode": "def sum_nested(arr):\n    total = 0\n    for item in arr:\n        if isinstance(item, list):\n            total += sum_nested(item)\n        else:\n            total += item\n    return total",
            "bugs": [
                {
                    "lineNumber": 5,
                    "description": "Add each recursive subtotal to the running total.",
                    "hint": "Trace a list inside another list.",
                    "fix": "total += sum_nested(item)",
                    "alternative": "total *= sum_nested(item)"
                }
            ]
        },
        {
            "title": "Factorial",
            "description": "Factorial returns zero for positive inputs. The last factor is missing.",
            "language": "python",
            "buggyCode": "def factorial(n):\n    result = 0\n    for i in range(1, n):\n        result *= i\n    return result",
            "correctCode": "def factorial(n):\n    result = 1\n    for i in range(1, n + 1):\n        result *= i\n    return result",
            "bugs": [
                {
                    "lineNumber": 2,
                    "description": "The multiplicative identity is one.",
                    "hint": "Which number leaves multiplication unchanged?",
                    "fix": "result = 1",
                    "alternative": "result = -1"
                },
                {
                    "lineNumber": 3,
                    "description": "The product must include n.",
                    "hint": "Trace the loop for n = 2.",
                    "fix": "for i in range(1, n + 1):",
                    "alternative": "for i in range(1, n - 1):"
                }
            ]
        },
        {
            "title": "Reverse String",
            "description": "The input comes back unchanged.",
            "language": "python",
            "buggyCode": "def reverse_string(s):\n    result = \"\"\n    for i in range(len(s)):\n        result = s[i] + result\n    return s",
            "correctCode": "def reverse_string(s):\n    result = \"\"\n    for i in range(len(s)):\n        result = s[i] + result\n    return result",
            "bugs": [
                {
                    "lineNumber": 5,
                    "description": "Return the accumulator after prepending each character.",
                    "hint": "Where did the loop store its work?",
                    "fix": "return result",
                    "alternative": "return s[0]"
                }
            ]
        },
    ],
    javascript: [
        {
            "title": "Binary Search",
            "description": "A one-item search is skipped. Searching above the midpoint can hang.",
            "language": "javascript",
            "buggyCode": "function binarySearch(arr, target) {\n    let left = 0;\n    let right = arr.length - 1;\n    while (left < right) {\n        const mid = Math.floor((left + right) / 2);\n        if (arr[mid] === target) return mid;\n        if (arr[mid] < target) left = mid;\n        else right = mid - 1;\n    }\n    return -1;\n}",
            "correctCode": "function binarySearch(arr, target) {\n    let left = 0;\n    let right = arr.length - 1;\n    while (left <= right) {\n        const mid = Math.floor((left + right) / 2);\n        if (arr[mid] === target) return mid;\n        if (arr[mid] < target) left = mid + 1;\n        else right = mid - 1;\n    }\n    return -1;\n}",
            "bugs": [
                {
                    "lineNumber": 4,
                    "description": "An inclusive interval still contains one element when its bounds meet.",
                    "hint": "What should happen when the bounds meet?",
                    "fix": "while (left <= right) {",
                    "alternative": "while (left >= right) {"
                },
                {
                    "lineNumber": 7,
                    "description": "The midpoint was checked already. Exclude it from the next interval.",
                    "hint": "Every step must shrink the interval.",
                    "fix": "if (arr[mid] < target) left = mid + 1;",
                    "alternative": "if (arr[mid] < target) left = mid - 1;"
                }
            ]
        },
        {
            "title": "Find Maximum",
            "description": "Negative inputs can return a value outside the array.",
            "language": "javascript",
            "buggyCode": "function findMax(arr) {\n    if (arr.length === 0) return undefined;\n    let max = 0;\n    for (let i = 1; i < arr.length; i++) {\n        if (arr[i] > max) {\n            max = arr[i];\n        }\n    }\n    return max;\n}",
            "correctCode": "function findMax(arr) {\n    if (arr.length === 0) return undefined;\n    let max = arr[0];\n    for (let i = 1; i < arr.length; i++) {\n        if (arr[i] > max) {\n            max = arr[i];\n        }\n    }\n    return max;\n}",
            "bugs": [
                {
                    "lineNumber": 3,
                    "description": "Seed the maximum with an actual element after checking for empty input.",
                    "hint": "Try a single negative number.",
                    "fix": "let max = arr[0];",
                    "alternative": "let max = 1;"
                }
            ]
        },
        {
            "title": "Sum Nested Array",
            "description": "Nested numbers reduce the sum.",
            "language": "javascript",
            "buggyCode": "function sumNested(arr) {\n    let total = 0;\n    for (const item of arr) {\n        if (Array.isArray(item)) {\n            total -= sumNested(item);\n        } else {\n            total += item;\n        }\n    }\n    return total;\n}",
            "correctCode": "function sumNested(arr) {\n    let total = 0;\n    for (const item of arr) {\n        if (Array.isArray(item)) {\n            total += sumNested(item);\n        } else {\n            total += item;\n        }\n    }\n    return total;\n}",
            "bugs": [
                {
                    "lineNumber": 5,
                    "description": "Add each recursive subtotal to the running total.",
                    "hint": "Trace a list inside another list.",
                    "fix": "total += sumNested(item);",
                    "alternative": "total *= sumNested(item);"
                }
            ]
        },
        {
            "title": "Factorial",
            "description": "Factorial returns zero for positive inputs. The last factor is missing.",
            "language": "javascript",
            "buggyCode": "function factorial(n) {\n    let result = 0;\n    for (let i = 1; i < n; i++) {\n        result *= i;\n    }\n    return result;\n}",
            "correctCode": "function factorial(n) {\n    let result = 1;\n    for (let i = 1; i <= n; i++) {\n        result *= i;\n    }\n    return result;\n}",
            "bugs": [
                {
                    "lineNumber": 2,
                    "description": "The multiplicative identity is one.",
                    "hint": "Which number leaves multiplication unchanged?",
                    "fix": "let result = 1;",
                    "alternative": "let result = -1;"
                },
                {
                    "lineNumber": 3,
                    "description": "The product must include n.",
                    "hint": "Trace the loop for n = 2.",
                    "fix": "for (let i = 1; i <= n; i++) {",
                    "alternative": "for (let i = 1; i >= n; i++) {"
                }
            ]
        },
        {
            "title": "Async Fetch",
            "description": "Successful requests still fail.",
            "language": "javascript",
            "buggyCode": "async function fetchData(url) {\n    const response = fetch(url);\n    if (response.ok) {\n        return await response.json();\n    }\n    throw new Error('Failed');\n}",
            "correctCode": "async function fetchData(url) {\n    const response = await fetch(url);\n    if (response.ok) {\n        return await response.json();\n    }\n    throw new Error('Failed');\n}",
            "bugs": [
                {
                    "lineNumber": 2,
                    "description": "Resolve the promise before checking the response status.",
                    "hint": "What does fetch return immediately?",
                    "fix": "const response = await fetch(url);",
                    "alternative": "const response = await JSON.parse(url);"
                }
            ]
        },
    ],
    typescript: [
        {
            "title": "Binary Search",
            "description": "A one-item search is skipped. Searching above the midpoint can hang.",
            "language": "typescript",
            "buggyCode": "function binarySearch(arr: number[], target: number): number {\n    let left = 0;\n    let right = arr.length - 1;\n    while (left < right) {\n        const mid = Math.floor((left + right) / 2);\n        if (arr[mid] === target) return mid;\n        if (arr[mid] < target) left = mid;\n        else right = mid - 1;\n    }\n    return -1;\n}",
            "correctCode": "function binarySearch(arr: number[], target: number): number {\n    let left = 0;\n    let right = arr.length - 1;\n    while (left <= right) {\n        const mid = Math.floor((left + right) / 2);\n        if (arr[mid] === target) return mid;\n        if (arr[mid] < target) left = mid + 1;\n        else right = mid - 1;\n    }\n    return -1;\n}",
            "bugs": [
                {
                    "lineNumber": 4,
                    "description": "An inclusive interval still contains one element when its bounds meet.",
                    "hint": "What should happen when the bounds meet?",
                    "fix": "while (left <= right) {",
                    "alternative": "while (left >= right) {"
                },
                {
                    "lineNumber": 7,
                    "description": "The midpoint was checked already. Exclude it from the next interval.",
                    "hint": "Every step must shrink the interval.",
                    "fix": "if (arr[mid] < target) left = mid + 1;",
                    "alternative": "if (arr[mid] < target) left = mid - 1;"
                }
            ]
        },
        {
            "title": "Type Guard",
            "description": "The union fails type checking.",
            "language": "typescript",
            "buggyCode": "interface User { name: string; age: number; }\ninterface Admin { name: string; role: string; }\n\nfunction greet(person: User | Admin): string {\n    if (person.role) {\n        return `Admin ${person.name}`;\n    }\n    return `User ${person.name}`;\n}",
            "correctCode": "interface User { name: string; age: number; }\ninterface Admin { name: string; role: string; }\n\nfunction greet(person: User | Admin): string {\n    if ('role' in person) {\n        return `Admin ${person.name}`;\n    }\n    return `User ${person.name}`;\n}",
            "bugs": [
                {
                    "lineNumber": 5,
                    "description": "The in operator narrows the union before property access.",
                    "hint": "Which property only exists on Admin?",
                    "fix": "if ('role' in person) {",
                    "alternative": "if (person.age) {"
                }
            ]
        },
        {
            "title": "Optional Chaining",
            "description": "Missing settings cause an exception.",
            "language": "typescript",
            "buggyCode": "interface Config {\n    settings?: { theme?: string };\n}\n\nfunction getTheme(config: Config): string {\n    return config.settings.theme ?? 'dark';\n}",
            "correctCode": "interface Config {\n    settings?: { theme?: string };\n}\n\nfunction getTheme(config: Config): string {\n    return config.settings?.theme ?? 'dark';\n}",
            "bugs": [
                {
                    "lineNumber": 6,
                    "description": "Optional chaining short-circuits before reading theme.",
                    "hint": "A non-null assertion has no runtime guard.",
                    "fix": "return config.settings?.theme ?? 'dark';",
                    "alternative": "return config.settings!.theme ?? 'dark';"
                }
            ]
        },
        {
            "title": "Generic Function",
            "description": "Strict mode rejects an empty input.",
            "language": "typescript",
            "buggyCode": "function getFirst<T>(arr: T[]): T {\n    if (arr.length === 0) return undefined;\n    return arr[0];\n}\n\nconst result = getFirst([]);",
            "correctCode": "function getFirst<T>(arr: T[]): T | undefined {\n    if (arr.length === 0) return undefined;\n    return arr[0];\n}\n\nconst result = getFirst([]);",
            "bugs": [
                {
                    "lineNumber": 1,
                    "description": "The return type must include undefined.",
                    "hint": "Read both return statements.",
                    "fix": "function getFirst<T>(arr: T[]): T | undefined {",
                    "alternative": "function getFirst<T>(arr: T[]): T[] {"
                }
            ]
        },
        {
            "title": "Async/Await Type",
            "description": "The response has no json method.",
            "language": "typescript",
            "buggyCode": "async function fetchUser(id: number): Promise<User> {\n    const response = fetch(`/api/users/${id}`);\n    const data = await response.json();\n    return data;\n}",
            "correctCode": "async function fetchUser(id: number): Promise<User> {\n    const response = await fetch(`/api/users/${id}`);\n    const data = await response.json();\n    return data;\n}",
            "bugs": [
                {
                    "lineNumber": 2,
                    "description": "Await fetch to get the Response.",
                    "hint": "Check the type before reading the body.",
                    "fix": "const response = await fetch(`/api/users/${id}`);",
                    "alternative": "const response = await JSON.parse(`/api/users/${id}`);"
                }
            ]
        },
    ],
    java: [
        {
            "title": "Binary Search",
            "description": "A one-item search is skipped. Searching above the midpoint can hang.",
            "language": "java",
            "buggyCode": "public int binarySearch(int[] arr, int target) {\n    int left = 0;\n    int right = arr.length - 1;\n    while (left < right) {\n        int mid = left + (right - left) / 2;\n        if (arr[mid] == target) return mid;\n        if (arr[mid] < target) left = mid;\n        else right = mid - 1;\n    }\n    return -1;\n}",
            "correctCode": "public int binarySearch(int[] arr, int target) {\n    int left = 0;\n    int right = arr.length - 1;\n    while (left <= right) {\n        int mid = left + (right - left) / 2;\n        if (arr[mid] == target) return mid;\n        if (arr[mid] < target) left = mid + 1;\n        else right = mid - 1;\n    }\n    return -1;\n}",
            "bugs": [
                {
                    "lineNumber": 4,
                    "description": "An inclusive interval still contains one element when its bounds meet.",
                    "hint": "What should happen when the bounds meet?",
                    "fix": "while (left <= right) {",
                    "alternative": "while (left >= right) {"
                },
                {
                    "lineNumber": 7,
                    "description": "The midpoint was checked already. Exclude it from the next interval.",
                    "hint": "Every step must shrink the interval.",
                    "fix": "if (arr[mid] < target) left = mid + 1;",
                    "alternative": "if (arr[mid] < target) left = mid - 1;"
                }
            ]
        },
        {
            "title": "Find Maximum",
            "description": "Negative inputs can return a value outside the array.",
            "language": "java",
            "buggyCode": "public int findMax(int[] arr) {\n    if (arr.length == 0) throw new IllegalArgumentException();\n    int max = 0;\n    for (int i = 1; i < arr.length; i++) {\n        if (arr[i] > max) {\n            max = arr[i];\n        }\n    }\n    return max;\n}",
            "correctCode": "public int findMax(int[] arr) {\n    if (arr.length == 0) throw new IllegalArgumentException();\n    int max = arr[0];\n    for (int i = 1; i < arr.length; i++) {\n        if (arr[i] > max) {\n            max = arr[i];\n        }\n    }\n    return max;\n}",
            "bugs": [
                {
                    "lineNumber": 3,
                    "description": "Seed the maximum with an actual element after checking for empty input.",
                    "hint": "Try a single negative number.",
                    "fix": "int max = arr[0];",
                    "alternative": "int max = 1;"
                }
            ]
        },
        {
            "title": "String Equals",
            "description": "Separate strings with identical content fail.",
            "language": "java",
            "buggyCode": "public boolean areEqual(String a, String b) {\n    if (a == null || b == null) {\n        return a == b;\n    }\n    return a == b;\n}",
            "correctCode": "public boolean areEqual(String a, String b) {\n    if (a == null || b == null) {\n        return a == b;\n    }\n    return a.equals(b);\n}",
            "bugs": [
                {
                    "lineNumber": 5,
                    "description": "equals checks text content.",
                    "hint": "Compare values, not identities.",
                    "fix": "return a.equals(b);",
                    "alternative": "return a != b;"
                }
            ]
        },
        {
            "title": "ArrayList Remove",
            "description": "Removing even items throws on the first pass.",
            "language": "java",
            "buggyCode": "public void removeEvens(ArrayList<Integer> list) {\n    for (int i = list.size(); i >= 0; i--) {\n        if (list.get(i) % 2 == 0) {\n            list.remove(i);\n        }\n    }\n}",
            "correctCode": "public void removeEvens(ArrayList<Integer> list) {\n    for (int i = list.size() - 1; i >= 0; i--) {\n        if (list.get(i) % 2 == 0) {\n            list.remove(i);\n        }\n    }\n}",
            "bugs": [
                {
                    "lineNumber": 2,
                    "description": "The final item is at size minus one.",
                    "hint": "Check the last valid index.",
                    "fix": "for (int i = list.size() - 1; i >= 0; i--) {",
                    "alternative": "for (int i = list.size() + 1; i >= 0; i--) {"
                }
            ]
        },
        {
            "title": "Factorial Integer Overflow",
            "description": "Factorial returns zero for positive inputs. The last factor is missing.",
            "language": "java",
            "buggyCode": "public long factorial(int n) {\n    long result = 0;\n    for (int i = 1; i < n; i++) {\n        result *= i;\n    }\n    return result;\n}",
            "correctCode": "public long factorial(int n) {\n    long result = 1;\n    for (int i = 1; i <= n; i++) {\n        result *= i;\n    }\n    return result;\n}",
            "bugs": [
                {
                    "lineNumber": 2,
                    "description": "The multiplicative identity is one.",
                    "hint": "Which number leaves multiplication unchanged?",
                    "fix": "long result = 1;",
                    "alternative": "long result = -1;"
                },
                {
                    "lineNumber": 3,
                    "description": "The product must include n.",
                    "hint": "Trace the loop for n = 2.",
                    "fix": "for (int i = 1; i <= n; i++) {",
                    "alternative": "for (int i = 1; i >= n; i++) {"
                }
            ]
        },
    ],
    cpp: [
        {
            "title": "Binary Search",
            "description": "A one-item search is skipped. Searching above the midpoint can hang.",
            "language": "cpp",
            "buggyCode": "int binarySearch(vector<int>& arr, int target) {\n    int left = 0;\n    int right = static_cast<int>(arr.size()) - 1;\n    while (left < right) {\n        int mid = left + (right - left) / 2;\n        if (arr[mid] == target) return mid;\n        if (arr[mid] < target) left = mid;\n        else right = mid - 1;\n    }\n    return -1;\n}",
            "correctCode": "int binarySearch(vector<int>& arr, int target) {\n    int left = 0;\n    int right = static_cast<int>(arr.size()) - 1;\n    while (left <= right) {\n        int mid = left + (right - left) / 2;\n        if (arr[mid] == target) return mid;\n        if (arr[mid] < target) left = mid + 1;\n        else right = mid - 1;\n    }\n    return -1;\n}",
            "bugs": [
                {
                    "lineNumber": 4,
                    "description": "An inclusive interval still contains one element when its bounds meet.",
                    "hint": "What should happen when the bounds meet?",
                    "fix": "while (left <= right) {",
                    "alternative": "while (left >= right) {"
                },
                {
                    "lineNumber": 7,
                    "description": "The midpoint was checked already. Exclude it from the next interval.",
                    "hint": "Every step must shrink the interval.",
                    "fix": "if (arr[mid] < target) left = mid + 1;",
                    "alternative": "if (arr[mid] < target) left = mid - 1;"
                }
            ]
        },
        {
            "title": "Memory Leak",
            "description": "Early return leaks the allocation.",
            "language": "cpp",
            "buggyCode": "void processData() {\n    int* arr = new int[100];\n    if (someCondition()) {\n        return;\n    }\n}",
            "correctCode": "void processData() {\n    unique_ptr<int[]> arr = make_unique<int[]>(100);\n    if (someCondition()) {\n        return;\n    }\n}",
            "bugs": [
                {
                    "lineNumber": 2,
                    "description": "A smart pointer releases the array when leaving scope.",
                    "hint": "Which type owns the buffer?",
                    "fix": "unique_ptr<int[]> arr = make_unique<int[]>(100);",
                    "alternative": "auto arr = new int[100];"
                }
            ]
        },
        {
            "title": "Iterator Invalidation",
            "description": "Removing adjacent values fails.",
            "language": "cpp",
            "buggyCode": "void removeEvens(vector<int>& v) {\n    for (auto it = v.begin(); it != v.end(); ) {\n        if (*it % 2 == 0) {\n            v.erase(it);\n        } else {\n            ++it;\n        }\n    }\n}",
            "correctCode": "void removeEvens(vector<int>& v) {\n    for (auto it = v.begin(); it != v.end(); ) {\n        if (*it % 2 == 0) {\n            it = v.erase(it);\n        } else {\n            ++it;\n        }\n    }\n}",
            "bugs": [
                {
                    "lineNumber": 4,
                    "description": "Continue with the iterator returned by erase.",
                    "hint": "Erasing invalidates an iterator.",
                    "fix": "it = v.erase(it);",
                    "alternative": "++it;"
                }
            ]
        },
        {
            "title": "Find Maximum",
            "description": "Negative inputs can return a value outside the array.",
            "language": "cpp",
            "buggyCode": "int findMax(const vector<int>& arr) {\n    if (arr.empty()) throw runtime_error(\"Empty array\");\n    int maxVal = 0;\n    for (size_t i = 1; i < arr.size(); i++) {\n        if (arr[i] > maxVal) {\n            maxVal = arr[i];\n        }\n    }\n    return maxVal;\n}",
            "correctCode": "int findMax(const vector<int>& arr) {\n    if (arr.empty()) throw runtime_error(\"Empty array\");\n    int maxVal = arr[0];\n    for (size_t i = 1; i < arr.size(); i++) {\n        if (arr[i] > maxVal) {\n            maxVal = arr[i];\n        }\n    }\n    return maxVal;\n}",
            "bugs": [
                {
                    "lineNumber": 3,
                    "description": "Seed the maximum with an actual element after checking for empty input.",
                    "hint": "Try a single negative number.",
                    "fix": "int maxVal = arr[0];",
                    "alternative": "int maxVal = 1;"
                }
            ]
        },
        {
            "title": "String Comparison",
            "description": "Identical text in different buffers compares unequal.",
            "language": "cpp",
            "buggyCode": "bool areEqual(const char* a, const char* b) {\n    if (a == nullptr || b == nullptr) {\n        return a == b;\n    }\n    return a == b;\n}",
            "correctCode": "bool areEqual(const char* a, const char* b) {\n    if (a == nullptr || b == nullptr) {\n        return a == b;\n    }\n    return strcmp(a, b) == 0;\n}",
            "bugs": [
                {
                    "lineNumber": 5,
                    "description": "strcmp returns zero for equal strings.",
                    "hint": "Compare the contents.",
                    "fix": "return strcmp(a, b) == 0;",
                    "alternative": "return strcmp(a, b) != 0;"
                }
            ]
        },
    ],
    go: [
        {
            "title": "Slice Append",
            "description": "The printed slice is too short.",
            "language": "go",
            "buggyCode": "func appendToSlice(s []int, val int) []int {\n    return append(s, val)\n}\n\nfunc main() {\n    nums := []int{1, 2, 3}\n    appendToSlice(nums, 4)\n    fmt.Println(nums)\n}",
            "correctCode": "func appendToSlice(s []int, val int) []int {\n    return append(s, val)\n}\n\nfunc main() {\n    nums := []int{1, 2, 3}\n    nums = appendToSlice(nums, 4)\n    fmt.Println(nums)\n}",
            "bugs": [
                {
                    "lineNumber": 7,
                    "description": "Append returns an updated slice header.",
                    "hint": "Look at the return value.",
                    "fix": "nums = appendToSlice(nums, 4)",
                    "alternative": "_ = appendToSlice(nums, 4)"
                }
            ]
        },
        {
            "title": "Range Loop Variable",
            "description": "All workers log the same ID.",
            "language": "go",
            "buggyCode": "func startWorkers(ids []int) {\n    for _, id := range ids {\n        go func(id int) {\n            fmt.Println(id)\n        }(0)\n    }\n}",
            "correctCode": "func startWorkers(ids []int) {\n    for _, id := range ids {\n        go func(id int) {\n            fmt.Println(id)\n        }(id)\n    }\n}",
            "bugs": [
                {
                    "lineNumber": 5,
                    "description": "Pass the current ID to the worker.",
                    "hint": "Check the argument passed to each goroutine.",
                    "fix": "}(id)",
                    "alternative": "}(-1)"
                }
            ]
        },
        {
            "title": "Error Handling",
            "description": "Read failures are silently ignored.",
            "language": "go",
            "buggyCode": "func readFile(path string) (string, error) {\n    data, err := ioutil.ReadFile(path)\n    if err == nil {\n        return \"\", err\n    }\n    return string(data), nil\n}",
            "correctCode": "func readFile(path string) (string, error) {\n    data, err := ioutil.ReadFile(path)\n    if err != nil {\n        return \"\", err\n    }\n    return string(data), nil\n}",
            "bugs": [
                {
                    "lineNumber": 3,
                    "description": "A non-nil error must reach the caller.",
                    "hint": "When does Go report an error?",
                    "fix": "if err != nil {",
                    "alternative": "if false {"
                }
            ]
        },
        {
            "title": "Nil Map",
            "description": "The first word causes a panic.",
            "language": "go",
            "buggyCode": "func countWords(words []string) map[string]int {\n    var counts map[string]int\n    for _, word := range words {\n        counts[word]++\n    }\n    return counts\n}",
            "correctCode": "func countWords(words []string) map[string]int {\n    counts := make(map[string]int)\n    for _, word := range words {\n        counts[word]++\n    }\n    return counts\n}",
            "bugs": [
                {
                    "lineNumber": 2,
                    "description": "Allocate a writable map before counting.",
                    "hint": "Can a nil map receive a write?",
                    "fix": "counts := make(map[string]int)",
                    "alternative": "counts := (map[string]int)(nil)"
                }
            ]
        },
        {
            "title": "Defer Order",
            "description": "Writing fails on a closed file.",
            "language": "go",
            "buggyCode": "func writeFile(path string, data []byte) error {\n    f, err := os.Create(path)\n    if err != nil {\n        return err\n    }\n    f.Close()\n    _, err = f.Write(data)\n    return err\n}",
            "correctCode": "func writeFile(path string, data []byte) error {\n    f, err := os.Create(path)\n    if err != nil {\n        return err\n    }\n    defer f.Close()\n    _, err = f.Write(data)\n    return err\n}",
            "bugs": [
                {
                    "lineNumber": 6,
                    "description": "Defer keeps the file open until the function exits.",
                    "hint": "Inspect resource lifetime.",
                    "fix": "defer f.Close()",
                    "alternative": "_ = f.Close()"
                }
            ]
        },
    ],
    rust: [
        {
            "title": "Ownership",
            "description": "The call fails type checking.",
            "language": "rust",
            "buggyCode": "fn process(s: &String) {\n    println!(\"{}\", s);\n}\n\nfn main() {\n    let text = String::from(\"hello\");\n    process(text);\n    println!(\"{}\", text);\n}",
            "correctCode": "fn process(s: &String) {\n    println!(\"{}\", s);\n}\n\nfn main() {\n    let text = String::from(\"hello\");\n    process(&text);\n    println!(\"{}\", text);\n}",
            "bugs": [
                {
                    "lineNumber": 7,
                    "description": "Borrow text so the caller can still print it.",
                    "hint": "The function takes a reference.",
                    "fix": "process(&text);",
                    "alternative": "process(*text);"
                }
            ]
        },
        {
            "title": "Mutable Borrow",
            "description": "A mutable borrow is rejected.",
            "language": "rust",
            "buggyCode": "fn main() {\n    let s = String::from(\"hello\");\n    {\n        let r1 = &mut s;\n        println!(\"{}\", r1);\n    }\n    let r2 = &mut s;\n    println!(\"{}\", r2);\n}",
            "correctCode": "fn main() {\n    let mut s = String::from(\"hello\");\n    {\n        let r1 = &mut s;\n        println!(\"{}\", r1);\n    }\n    let r2 = &mut s;\n    println!(\"{}\", r2);\n}",
            "bugs": [
                {
                    "lineNumber": 2,
                    "description": "The binding needs mut to allow mutable references.",
                    "hint": "Look at the original binding.",
                    "fix": "let mut s = String::from(\"hello\");",
                    "alternative": "const s = String::from(\"hello\");"
                }
            ]
        },
        {
            "title": "Option Unwrap",
            "description": "A missing user appears to exist.",
            "language": "rust",
            "buggyCode": "fn find_user(id: u32) -> Option<String> {\n    if id == 1 {\n        Some(String::from(\"Alice\"))\n    } else {\n        Some(String::new())\n    }\n}\n\nfn main() {\n    match find_user(2) {\n        Some(name) => println!(\"{}\", name),\n        None => println!(\"User not found\"),\n    }\n}",
            "correctCode": "fn find_user(id: u32) -> Option<String> {\n    if id == 1 {\n        Some(String::from(\"Alice\"))\n    } else {\n        None\n    }\n}\n\nfn main() {\n    match find_user(2) {\n        Some(name) => println!(\"{}\", name),\n        None => println!(\"User not found\"),\n    }\n}",
            "bugs": [
                {
                    "lineNumber": 5,
                    "description": "None distinguishes a failed lookup from an empty name.",
                    "hint": "Which variant signals absence?",
                    "fix": "None",
                    "alternative": "Some(id.to_string())"
                }
            ]
        },
        {
            "title": "Result Error Handling",
            "description": "A missing file panics instead of returning an error.",
            "language": "rust",
            "buggyCode": "use std::fs::File;\nuse std::io::Read;\n\nfn read_config() -> Result<String, std::io::Error> {\n    let mut file = File::open(\"config.txt\").unwrap();\n    let mut contents = String::new();\n    file.read_to_string(&mut contents)?;\n    Ok(contents)\n}",
            "correctCode": "use std::fs::File;\nuse std::io::Read;\n\nfn read_config() -> Result<String, std::io::Error> {\n    let mut file = File::open(\"config.txt\")?;\n    let mut contents = String::new();\n    file.read_to_string(&mut contents)?;\n    Ok(contents)\n}",
            "bugs": [
                {
                    "lineNumber": 5,
                    "description": "The question mark returns early with Err.",
                    "hint": "How can Result propagate an error?",
                    "fix": "let mut file = File::open(\"config.txt\")?;",
                    "alternative": "let mut file = File::open(\"config.txt\").expect(\"missing\");"
                }
            ]
        },
        {
            "title": "Vector Index",
            "description": "An invalid index causes a panic.",
            "language": "rust",
            "buggyCode": "fn get_element(v: &Vec<i32>, index: usize) -> Option<i32> {\n    Some(v[index])\n}\n\nfn main() {\n    let nums = vec![1, 2, 3];\n    match get_element(&nums, 10) {\n        Some(val) => println!(\"{}\", val),\n        None => println!(\"Index out of bounds\"),\n    }\n}",
            "correctCode": "fn get_element(v: &Vec<i32>, index: usize) -> Option<i32> {\n    v.get(index).copied()\n}\n\nfn main() {\n    let nums = vec![1, 2, 3];\n    match get_element(&nums, 10) {\n        Some(val) => println!(\"{}\", val),\n        None => println!(\"Index out of bounds\"),\n    }\n}",
            "bugs": [
                {
                    "lineNumber": 2,
                    "description": "get returns None safely and copied produces an owned value.",
                    "hint": "Keep the Option intact.",
                    "fix": "v.get(index).copied()",
                    "alternative": "Some(*v.get(index).unwrap())"
                }
            ]
        },
    ],
};
